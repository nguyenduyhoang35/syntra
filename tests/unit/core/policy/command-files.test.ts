import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileCache, gitAliasFromConfig, packageScripts, parseGitConfig, resolveDirectory } from '../../../../src/core/policy/command-files';
import { unwrap, WRAPPERS, xargsReplacement } from '../../../../src/core/policy/command-wrappers';
import { packageRun } from '../../../../src/core/policy/package-scripts';
import { UNKNOWN } from '../../../../src/core/policy/shell-text';
import { writeTree } from '../../../helpers/fs-tree';

describe('FileCache', () => {
  const dir = writeTree({ 'a.sh': 'echo a\n', 'big.sh': 'x'.repeat(300 * 1024) });
  writeFileSync(join(dir, 'bin'), Buffer.from([1, 0, 2]));

  it('should classify files and read each once', () => {
    const files = new FileCache();
    expect(files.read(join(dir, 'a.sh'))).toEqual({ kind: 'text', text: 'echo a\n' });
    expect(files.read(join(dir, 'a.sh'))).toBe(files.read(join(dir, 'a.sh')));
    expect(files.read(join(dir, 'bin'))).toEqual({ kind: 'binary' });
    expect(files.read(join(dir, 'big.sh'))).toMatchObject({ kind: 'unreadable', reason: 'is larger than 256 KB' });
    expect(files.read(join(dir, 'none'))).toEqual({ kind: 'missing' });
    expect(files.read(join(dir, 'a.sh', 'under-a-file'))).toEqual({ kind: 'missing' });
    expect(files.read(dir)).toEqual({ kind: 'missing' });
    expect(files.text(join(dir, 'bin'))).toBeUndefined();
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('should report a file it may not read', () => {
    const locked = join(writeTree({ 'locked.sh': 'echo' }), 'locked.sh');
    chmodSync(locked, 0o000);
    expect(new FileCache().read(locked)).toEqual({ kind: 'unreadable', reason: 'cannot be read' });
    chmodSync(locked, 0o600);
  });

  it('should resolve directories', () => {
    expect(resolveDirectory('/a', 'b')).toBe(resolve('/a', 'b'));
    expect(resolveDirectory(null, '/b')).toBe('/b');
    expect(resolveDirectory(null, 'b')).toBeNull();
    expect(resolveDirectory('/a', `b${UNKNOWN}`)).toBeNull();
  });
});

describe('package scripts', () => {
  const root = writeTree({
    'package.json': JSON.stringify({ scripts: { build: 'tsc', pretest: 'lint', test: 'vitest', posttest: 'report', odd: 1 } }),
    'sub/deeper/file.txt': '',
    'bad/package.json': '{ not json',
    'plain/package.json': '{"name":"x"}',
  });
  writeFileSync(join(root, 'sub', 'package.json.tmp'), '');
  mkdirSync(join(root, 'huge'));
  writeFileSync(join(root, 'huge', 'package.json'), `{"scripts":{},"pad":"${'x'.repeat(300 * 1024)}"}`);
  const files = new FileCache();

  it('should read the nearest package.json and keep string scripts', () => {
    expect(packageScripts(files, join(root, 'sub', 'deeper'))).toEqual({
      kind: 'scripts',
      dir: root,
      scripts: { build: 'tsc', pretest: 'lint', test: 'vitest', posttest: 'report' },
    });
    expect(packageScripts(files, join(root, 'bad'))).toEqual({ kind: 'none' });
    expect(packageScripts(files, join(root, 'plain'))).toEqual({ kind: 'none' });
    expect(packageScripts(files, join(root, 'huge'))).toMatchObject({ kind: 'unreadable' });
    expect(packageScripts(files, '/')).toEqual({ kind: 'none' });
  });

  it('should tell what a package manager command runs', () => {
    const run = (line: string, cwd: string | null = root) => packageRun(line.split(' ')[0]!, line.split(' '), cwd, files);
    expect(run('npm test')).toEqual({ kind: 'scripts', dir: root, texts: ['lint', 'vitest', 'report'] });
    expect(run('npm t')).toMatchObject({ texts: ['lint', 'vitest', 'report'] });
    expect(run('npm --prefix=sub run build')).toMatchObject({ texts: ['tsc'] });
    expect(run('npm --prefix sub run --if-present build')).toMatchObject({ texts: ['tsc'] });
    expect(run('pnpm test')).toMatchObject({ kind: 'scripts' });
    expect(run('yarn start')).toEqual({ kind: 'scripts', dir: root, texts: [] });
    expect(run('yarn install')).toEqual({ kind: 'none' });
    expect(run('bun test')).toEqual({ kind: 'none' });
    expect(run('npm run')).toEqual({ kind: 'none' });
    expect(run('npm exec -- eslint .')).toEqual({ kind: 'runner', words: ['exec', '--', 'eslint', '.'] });
    expect(run('pnpm dlx cowsay')).toEqual({ kind: 'runner', words: ['dlx', 'cowsay'] });
    expect(run('npm run build --workspace=app')).toMatchObject({ kind: 'unchecked' });
    expect(run('npm run build', null)).toMatchObject({ kind: 'unchecked' });
    expect(run(`npm run ${UNKNOWN}`)).toMatchObject({ kind: 'unchecked' });
    const huge = run('npm --prefix huge run build');
    expect(huge.kind === 'unchecked' ? huge.reason : '').toContain('cannot be read');
    expect(run('npm --prefix /tmp/no-such-dir-here run build')).toEqual({ kind: 'none' });
    expect(packageRun('npm', ['npm', 'test'], root, null)).toEqual({ kind: 'none' });
    expect(run('npm -C sub run build')).toMatchObject({ texts: ['tsc'] });
    expect(run('npm --prefix')).toEqual({ kind: 'none' });
    expect(run('npm')).toEqual({ kind: 'none' });
  });
});

describe('git config', () => {
  it('should parse sections, quotes, escapes, comments and continuation lines', () => {
    const text = [
      '# comment',
      '; comment',
      '[Alias]',
      '\tA = "push  --force" # trailing',
      '\tb = say \\"hi\\"\\tthere ; note',
      '\tc = one \\',
      'two',
      '\tflag',
      '[remote "Origin"]',
      '\turl = x',
      '[weird "a\\"b"]',
      'k=v',
      'not a key line!',
      '[esc]',
      '\td = a\\qb',
      '\te = end\\',
    ].join('\n');
    expect(parseGitConfig(text)).toEqual([
      { key: 'alias.a', value: 'push  --force' },
      { key: 'alias.b', value: 'say "hi"\tthere' },
      { key: 'alias.c', value: 'one two' },
      { key: 'alias.flag', value: 'true' },
      { key: 'remote.Origin.url', value: 'x' },
      { key: 'weird.a"b.k', value: 'v' },
      { key: 'esc.d', value: 'ab' },
      { key: 'esc.e', value: 'end' },
    ]);
  });

  it('should look aliases up in system, user, included and repository config, later files winning', () => {
    const home = writeTree({
      '.gitconfig': '[alias]\n\tx = from-home\n\ty = from-home\n[include]\n\tpath = ~/inc.cfg\n[includeIf "gitdir:~/w/"]\n\tpath = rel.cfg\n',
      'inc.cfg': '[alias]\n\tinc = from-include\n',
      'rel.cfg': '[alias]\n\trel = from-relative\n',
      'xdg/git/config': '[alias]\n\txdg = from-xdg\n',
      'abs.cfg': '[alias]\n\tabs = from-absolute\n',
    });
    const repo = writeTree({ '.git/config': `[alias]\n\ty = from-repo\n[include]\n\tpath = ${join(home, 'abs.cfg').replaceAll('\\', '/')}\n`, '.git/config.worktree': '[alias]\n\twt = from-worktree\n', 'src/a.ts': '' });
    const files = new FileCache();
    const env = { HOME: home, XDG_CONFIG_HOME: join(home, 'xdg') };
    const alias = (name: string, cwd: string | null = join(repo, 'src')) => gitAliasFromConfig(files, cwd, env, name);
    expect([alias('x'), alias('Y'), alias('inc'), alias('rel'), alias('xdg'), alias('abs'), alias('wt'), alias('none')]).toEqual([
      'from-home', 'from-repo', 'from-include', 'from-relative', 'from-xdg', 'from-absolute', 'from-worktree', undefined,
    ]);
    expect(alias('y', null)).toBe('from-home');
    expect(gitAliasFromConfig(files, '/', env, 'x')).toBe('from-home');
    expect(gitAliasFromConfig(files, repo, { GIT_CONFIG_GLOBAL: join(home, 'inc.cfg') }, 'inc')).toBe('from-include');
    expect(gitAliasFromConfig(files, repo, {}, 'x')).toBeUndefined();
    expect(gitAliasFromConfig(new FileCache(), repo, { HOME: undefined, XDG_CONFIG_HOME: join(home, 'xdg') }, 'xdg')).toBe('from-xdg');
  });

  it('should not follow ~/ includes without a home directory', () => {
    const dir = writeTree({ 'g.cfg': '[include]\n\tpath = ~/x.cfg\n[alias]\n\ta = b\n' });
    expect(gitAliasFromConfig(new FileCache(), null, { GIT_CONFIG_GLOBAL: join(dir, 'g.cfg') }, 'a')).toBe('b');
  });
});

describe('wrappers', () => {
  it('should find the command a wrapper runs', () => {
    expect(unwrap(['sudo', '-u', 'x', '-E', '--', 'rm', '-rf'], WRAPPERS.sudo!).command).toEqual(['rm', '-rf']);
    expect(unwrap(['sudo', '--chdir=/tmp', 'ls'], WRAPPERS.sudo!)).toEqual({ command: ['ls'], texts: [], directory: '/tmp' });
    expect(unwrap(['env', '-iC', 'sub', 'A=1', 'ls'], WRAPPERS.env!)).toEqual({ command: ['ls'], texts: [], directory: 'sub' });
    expect(unwrap(['env', '-S', 'rm -rf x', 'y'], WRAPPERS.env!)).toEqual({ command: ['y'], texts: ['rm -rf x'] });
    expect(unwrap(['env', '--split-string=ls'], WRAPPERS.env!).texts).toEqual(['ls']);
    expect(unwrap(['timeout', '-k', '5', '10', 'make'], WRAPPERS.timeout!).command).toEqual(['make']);
    expect(unwrap(['stdbuf', '-oL', 'git', 'push'], WRAPPERS.stdbuf!).command).toEqual(['git', 'push']);
    expect(unwrap(['flock', 'lock', '-c', 'make'], WRAPPERS.flock!)).toEqual({ command: [], texts: ['make'] });
    expect(unwrap(['nice', '-n'], WRAPPERS.nice!).command).toEqual([]);
    expect(unwrap(['sudo', '--preserve-env', 'ls'], WRAPPERS.sudo!).command).toEqual(['ls']);
  });

  it('should find what xargs replaces with each input item', () => {
    expect(xargsReplacement(['xargs', '-I', '%', 'rm', '%'])).toBe('%');
    expect(xargsReplacement(['xargs', '-n', '1', '-I{}', 'rm'])).toBe('{}');
    expect(xargsReplacement(['xargs', '--replace=@'])).toBe('@');
    expect(xargsReplacement(['xargs', '-i', 'rm'])).toBe('{}');
    expect(xargsReplacement(['xargs', '-0', 'rm', '-I', 'x'])).toBeUndefined();
    expect(xargsReplacement(['xargs', '-0'])).toBeUndefined();
  });
});
