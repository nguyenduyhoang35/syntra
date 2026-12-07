import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashTree } from '../helpers/fs-tree';
import { REPO_ROOT } from '../helpers/repo-root';

/** A new user's first run through bin/cli.js: init, diagnose, gates, uninstall. */
const CLI = join(REPO_ROOT, 'bin', 'cli.js');

function gitProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'first-run-'));
  writeFileSync(join(root, '.gitconfig'), '');
  writeFileSync(join(root, 'package.json'), '{"name":"demo","version":"1.0.0"}\n');
  writeFileSync(join(root, 'AGENTS.md'), '# Team rules\n');
  const git = (...args: string[]) => spawnSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { encoding: 'utf8' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  return root;
}

function cli(cwd: string, args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: join(cwd, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', ...env } });
}

const withoutState = (tree: Record<string, string>) => Object.fromEntries(Object.entries(tree).filter(([path]) => !path.startsWith('.syntra/')));

describe('first run', () => {
  it('should check the machine, install, show the next steps, and stay healthy', () => {
    const root = gitProject();
    const init = cli(root, ['init', '--adapter', 'claude-code,codex', '--yes']);

    expect(init.status, init.stderr).toBe(0);
    expect(init.stdout).toContain('Syntra diagnose:');
    expect(init.stdout).toMatch(/Applied transaction txn-/);
    expect(init.stdout).toContain('Next steps:');
    expect(init.stdout).toContain('Claude Code: run `claude` here');
    expect(init.stdout).toContain('Codex: run `codex` here; trust the project and approve its hooks with /hooks');
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toContain('# Team rules');

    const doctor = cli(root, ['doctor']);
    expect(doctor.status).toBe(0);
    const diagnose = JSON.parse(cli(root, ['diagnose', '--json']).stdout) as { checks: Array<{ id: string; status: string }>; summary: { fail: number } };
    expect(diagnose.summary.fail).toBe(0);
    expect(diagnose.checks.find((check) => check.id === 'install')?.status).toBe('PASS');
  });

  it('should write nothing when a check fails', () => {
    const missing = join(mkdtempSync(join(tmpdir(), 'first-run-')), 'nope');
    const init = cli(REPO_ROOT, ['init', missing, '--yes']);

    expect(init.status).toBe(1);
    expect(init.stderr).toContain('Nothing was written');
    expect(existsSync(missing)).toBe(false);
  });

  it('should not apply without --yes when nobody can answer', () => {
    const root = gitProject();
    const before = hashTree(root);
    const init = cli(root, ['init']);

    expect(init.status).toBe(1);
    expect(init.stderr).toContain('re-run with --yes');
    expect(hashTree(root)).toEqual(before);
  });

  it('should uninstall back to the project before the first setup', () => {
    const root = gitProject();
    const before = hashTree(root);
    expect(cli(root, ['init', '--yes']).status).toBe(0);
    expect(cli(root, ['update', '--adapter', 'codex', '--yes']).status).toBe(0);

    const result = cli(root, ['uninstall']);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('The project is back to its state before the first setup.');
    expect(withoutState(hashTree(root))).toEqual(before);
    expect(cli(root, ['uninstall']).stderr).toContain('Nothing to uninstall');
  });

  it('should write a bug report without the home directory or credentials', () => {
    const root = gitProject();
    const report = cli(root, ['diagnose', '--bug-report'], { HOME: root, USERPROFILE: root, OPENAI_API_KEY: 'sk-proj-ABCDEFGHIJKLMNOPQRSTUVWX' });

    expect(report.status).toBe(0);
    expect(report.stdout).toContain('### Environment');
    expect(report.stdout).not.toContain(root);
    expect(report.stdout).not.toContain('sk-proj-');
  });
});
