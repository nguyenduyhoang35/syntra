import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bugReport, diagnose, renderDiagnose, type DiagnoseOptions } from '../../../src/app/diagnose';
import { runSetup } from '../../../src/app/setup';
import { writeTree } from '../../helpers/fs-tree';
import { REPO_ROOT } from '../../helpers/repo-root';

const DIST = join(REPO_ROOT, 'dist');
const noHosts = (name: string) => (name === 'git' ? 'git' : null);
const options = (root: string, extra: Partial<DiagnoseOptions> = {}): DiagnoseOptions => ({ root, packageRoot: REPO_ROOT, which: noHosts, versionOf: () => null, ...extra });
const byId = (report: ReturnType<typeof diagnose>, id: string) => report.checks.find((check) => check.id === id);

describe('diagnose', () => {
  it('should fail an old Node.js with how to fix it', () => {
    const report = diagnose(options(writeTree({}), { nodeVersion: 'v18.19.0' }));
    expect(byId(report, 'node')).toMatchObject({ status: 'FAIL', fix: expect.stringContaining('Node.js 20') as unknown });
    expect(report.summary.fail).toBeGreaterThan(0);
    expect(renderDiagnose(report)).toContain('problem(s) to fix');
  });

  it('should fail a directory that does not exist, and skip the project checks', () => {
    const report = diagnose(options(join(writeTree({}), 'missing')));
    expect(byId(report, 'project')).toMatchObject({ status: 'FAIL' });
    expect(byId(report, 'install')).toBeUndefined();
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('should fail a directory it cannot write to', () => {
    const root = writeTree({});
    chmodSync(root, 0o500);
    try {
      expect(byId(diagnose(options(root)), 'project')).toMatchObject({ status: 'FAIL', detail: expect.stringContaining('not writable') as unknown });
    } finally {
      chmodSync(root, 0o700);
    }
  });

  it('should warn when no host is on PATH and pass the one that is, with its version', () => {
    const none = diagnose(options(writeTree({})));
    expect(byId(none, 'host.claude-code')?.status).toBe('WARN');
    expect(byId(none, 'host.codex')?.status).toBe('WARN');

    const one = diagnose(options(writeTree({}), { which: (name) => (name === 'codex' ? '/opt/bin/codex' : null), versionOf: () => 'codex-cli 0.9.0' }));
    expect(byId(one, 'host.codex')).toMatchObject({ status: 'PASS', detail: 'codex codex-cli 0.9.0 at /opt/bin/codex' });
    expect(byId(one, 'host.claude-code')?.status).toBe('INFO');
  });

  it('should say what setup does with existing host configuration', () => {
    const report = diagnose(options(writeTree({ 'AGENTS.md': '# Team\n', '.claude/settings.json': '{}' })));
    expect(byId(report, 'existing-config')).toMatchObject({ status: 'INFO', detail: expect.stringContaining('AGENTS.md') as unknown });
  });

  it('should report a healthy install, then each problem with its fix', () => {
    const root = writeTree({});
    runSetup({ root, distDir: DIST });
    expect(byId(diagnose(options(root)), 'install')?.status).toBe('PASS');

    writeFileSync(join(root, '.claude', 'settings.json'), '{ broken');
    const report = diagnose(options(root));
    expect(byId(report, 'install')?.status).toBe('WARN');
    expect(byId(report, 'install.invalid-json')).toMatchObject({ status: 'FAIL', fix: expect.stringContaining('JSON') as unknown });
  });

  it('should never print environment values, and redact the bug report', () => {
    const secret = 'sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWX';
    process.env.ANTHROPIC_API_KEY = secret;
    try {
      const home = writeTree({});
      const root = join(home, 'work');
      const report = diagnose(options(writeTree({}), { which: () => `${home}/bin/claude ${secret}`, versionOf: () => null }));
      const text = JSON.stringify(report) + renderDiagnose(report);
      expect(text).not.toContain('ANTHROPIC_API_KEY');

      const issue = bugReport({ ...report, project: root }, home);
      expect(issue).not.toContain(secret);
      expect(issue).toContain('[REDACTED:api-key]');
      expect(issue).not.toContain(home);
      expect(issue).toContain('~/bin/claude');
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
  });
});
