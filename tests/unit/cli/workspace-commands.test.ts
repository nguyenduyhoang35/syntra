import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main, type CliIO } from '../../../src/cli/main';
import { hashTree } from '../../helpers/fs-tree';
import { REPO_ROOT } from '../../helpers/repo-root';

const MANIFEST = join('.syntra', 'manifest.json');

async function cli(cwd: string, argv: string[], answers: string[] = []) {
  let out = '';
  let err = '';
  const queue = [...answers];
  const io: CliIO = {
    cwd,
    write: (text) => {
      out += text;
    },
    error: (text) => {
      err += text;
    },
    ask: answers.length ? () => Promise.resolve(queue.shift() ?? '') : null,
  };
  return { code: await main(argv, io), out, err };
}

/** A folder with two sibling repositories of different stacks and one plain folder. */
function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'workspace-'));
  for (const [name, template] of [
    ['api-service', 'backend'],
    ['web-app', 'frontend-vite'],
  ] as const) {
    const root = join(dir, name);
    cpSync(join(REPO_ROOT, 'templates', template), root, { recursive: true });
    spawnSync('git', ['init', '-q', root]);
  }
  mkdirSync(join(dir, 'notes'));
  return dir;
}

describe('workspace — discovery and review', () => {
  it('should list the repositories and whether each is set up', async () => {
    const dir = workspace();

    const listed = await cli(dir, ['workspace', 'list']);

    expect(listed.code).toBe(0);
    expect(listed.out).toContain('2 repositories (git work trees one level down)');
    expect(listed.out).toMatch(/api-service\s+not set up/);
    expect(listed.out).not.toContain('notes');
  });

  it('should show each repository its own plan and write nothing on diff or without --yes', async () => {
    const dir = workspace();
    const before = hashTree(dir);

    const diff = await cli(dir, ['workspace', 'diff']);
    expect(diff.code).toBe(0);
    expect(diff.out).toContain('== api-service ==');
    expect(diff.out).toContain('== web-app ==');
    expect(diff.out).toMatch(/Project: .*javascript|Project: .*typescript/);
    expect(diff.out).toMatch(/api-service\s+\d+ change\(s\) to apply/);

    const refused = await cli(dir, ['workspace', 'setup']);
    expect(refused.code).toBe(1);
    expect(refused.err).toContain('Not applied');

    const declined = await cli(dir, ['workspace', 'setup'], ['n']);
    expect(declined.code).toBe(1);
    expect(declined.out).toContain('Cancelled');
    expect(hashTree(dir)).toEqual(before);
  });

  it('should refuse an unknown action, an unknown repository and a folder without repositories', async () => {
    const dir = workspace();

    expect((await cli(dir, ['workspace'])).err).toContain('Usage: create-syntra workspace');
    expect((await cli(dir, ['workspace', 'toString'])).code).toBe(1);
    expect((await cli(dir, ['workspace', 'diff', '--repo', 'mobile'])).err).toContain('Not in this workspace: mobile');
    expect((await cli(dir, ['workspace', 'list', 'notes'])).err).toContain('No git repository one level down');
  });
});

describe('workspace — setup, doctor, update, rollback', () => {
  it('should set up each repository on its own and keep going when one fails', async () => {
    const dir = workspace();
    mkdirSync(join(dir, 'web-app', '.syntra'), { recursive: true });
    writeFileSync(join(dir, 'web-app', '.syntra', 'selection.json'), JSON.stringify({ exclude: { 'agent.does-not-exist': 'not ours' } }));

    const setup = await cli(dir, ['workspace', 'setup', '--yes']);

    expect(setup.code).toBe(1);
    expect(setup.out).toMatch(/ok\s+api-service\s+applied \S+/);
    expect(setup.out).toMatch(/FAILED\s+web-app\s+.*agent\.does-not-exist/);
    expect(setup.out).toContain('1 of 2 repositories failed.');
    expect(existsSync(join(dir, 'api-service', MANIFEST))).toBe(true);
    expect(existsSync(join(dir, 'web-app', MANIFEST))).toBe(false);
  });

  it('should check, update and roll back each repository, skipping one never set up', async () => {
    const dir = workspace();
    expect((await cli(dir, ['workspace', 'setup', '--yes', '--repo', 'api-service'])).code).toBe(0);

    const doctor = await cli(dir, ['workspace', 'doctor']);
    expect(doctor.code).toBe(1);
    expect(doctor.out).toMatch(/ok\s+api-service\s+healthy/);
    expect(doctor.out).toContain('NOT_INSTALLED');

    const update = await cli(dir, ['workspace', 'update', '--yes']);
    expect(update.code).toBe(0);
    expect(update.out).toMatch(/ok\s+api-service\s+already up to date/);
    expect(update.out).toMatch(/skipped\s+web-app\s+not set up/);

    expect((await cli(dir, ['workspace', 'rollback'])).err).toContain('--repo <names>, or pass --all');
    const rolledBack = await cli(dir, ['workspace', 'rollback', '--all']);
    expect(rolledBack.code).toBe(0);
    expect(rolledBack.out).toMatch(/ok\s+api-service\s+rolled back \S+: restored \d+, removed \d+/);
    expect(rolledBack.out).toMatch(/skipped\s+web-app\s+not set up/);
    expect(existsSync(join(dir, 'api-service', MANIFEST))).toBe(false);

    const named = await cli(dir, ['workspace', 'rollback', '--repo', 'web-app']);
    expect(named.code).toBe(1);
    expect(named.out).toMatch(/FAILED\s+web-app\s+Nothing to roll back/);
  });

  it('should take the repositories from the workspace file, the folder itself included when listed', async () => {
    const dir = workspace();
    spawnSync('git', ['init', '-q', dir]);
    mkdirSync(join(dir, '.syntra'), { recursive: true });
    writeFileSync(join(dir, '.syntra', 'workspace.json'), JSON.stringify({ repos: ['web-app'] }));

    const listed = await cli(dir, ['workspace', 'list']);

    expect(listed.out).toContain('1 repository (.syntra/workspace.json)');
    expect(listed.out).toContain('web-app');
    expect(listed.out).not.toContain('api-service');
  });
});
