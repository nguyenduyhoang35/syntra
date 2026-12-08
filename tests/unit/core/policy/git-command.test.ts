import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandGit, normaliseGitOptions, type GitContext } from '../../../../src/core/policy/git-command';
import { UNKNOWN } from '../../../../src/core/policy/shell-text';

function context(files: Record<string, string> = {}, cwd: string | null | undefined = '/repo'): GitContext & { lookups: Array<[string, string | null]> } {
  const lookups: Array<[string, string | null]> = [];
  return {
    cwd,
    sessionAliases: new Map(),
    lookups,
    aliasFromConfig: (name, dir) => {
      lookups.push([name, dir]);
      return files[name];
    },
  };
}

const git = (args: string, ctx: GitContext = context()) => expandGit(args.split(' '), ctx);

describe('normaliseGitOptions', () => {
  it('should expand unambiguous and ambiguous long option prefixes to the stricter option', () => {
    expect(normaliseGitOptions('reset', ['--har', 'HEAD'])).toEqual(['--hard', 'HEAD']);
    expect(normaliseGitOptions('push', ['--forc', '--force-with', '--push-opt=ci.skip', '--zzz'])).toEqual(['--force', '--force-with-lease', '--push-option=ci.skip', '--zzz']);
    expect(normaliseGitOptions('log', ['--forc'])).toEqual(['--forc']);
  });

  it('should split short option clusters up to a value option', () => {
    expect(normaliseGitOptions('clean', ['-fdx'])).toEqual(['-f', '-d', '-x']);
    expect(normaliseGitOptions('push', ['-uof', 'x'])).toEqual(['-u', '-o', 'f', 'x']);
    expect(normaliseGitOptions('checkout', ['-fb'])).toEqual(['-f', '-b']);
    expect(normaliseGitOptions('checkout', ['--', '-fd'])).toEqual(['--', '-fd']);
  });

  it('should add the destination and --force of push refspecs and -D for a forced branch delete', () => {
    expect(normaliseGitOptions('push', ['origin', '+HEAD:refs/heads/main', 'a:', ':old', '-o', 'x:y'])).toEqual(['origin', '+HEAD:refs/heads/main', 'a:', ':old', '-o', 'x:y', '--force', 'main', 'old']);
    expect(normaliseGitOptions('branch', ['--delete', '-f', 'x'])).toEqual(['--delete', '-f', 'x', '-D']);
    expect(normaliseGitOptions('branch', ['-d', 'x'])).toEqual(['-d', 'x']);
  });
});

describe('expandGit', () => {
  it('should drop git global options and follow -C', () => {
    const ctx = context({ up: 'push --force' });
    expect(git('-C sub --no-pager -c color.ui=never --git-dir=.git up', ctx).commands).toEqual([['git', 'push', '--force']]);
    expect(ctx.lookups).toEqual([['up', resolve('/repo', 'sub')]]);
    expect(git('--weird push').commands).toEqual([['git', '--weird', 'push']]);
    expect(git('').commands).toEqual([['git']]);
    expect(expandGit(['-C'], context()).commands).toEqual([['git']]);
  });

  it('should treat a directory only known at run time as unknown', () => {
    const ctx = context();
    const result = expandGit(['-C', `/x/${UNKNOWN}`, 'foo'], ctx);
    expect(result.unresolved).toEqual(['foo']);
    expect(ctx.lookups).toEqual([['foo', null]]);
    expect(git('-C /abs foo', context({}, null)).unresolved).toEqual([]);
    expect(git('-C rel foo', context({}, null)).unresolved).toEqual(['foo']);
  });

  it('should not read config files when no directory is known', () => {
    const ctx = { ...context({ up: 'push --force' }), cwd: undefined };
    expect(git('-C /abs up', ctx).commands).toEqual([['git', 'up']]);
    expect(ctx.lookups).toEqual([]);
  });

  it('should take aliases from -c, from git config earlier on the line, and never for git commands', () => {
    const ctx = context({ status: 'reset --hard' });
    expect(expandGit(['-c', 'alias.p=push --force', 'p'], ctx).commands).toEqual([['git', 'push', '--force']]);
    expandGit(['config', '--global', 'alias.w', 'reset --hard'], ctx);
    expandGit(['config', 'alias.get-only'], ctx);
    expect(git('W', ctx).commands).toEqual([['git', 'reset', '--hard']]);
    expect(git('status', ctx).commands).toEqual([['git', 'status']]);
    expect(git('get-only', ctx).commands).toEqual([['git', 'get-only']]);
  });

  it('should run ! aliases as shell commands with quoted arguments', () => {
    const result = expandGit(['nuke', 'a b', "it's"], context({ nuke: '!rm -rf' }));
    expect(result.shellTexts).toEqual([`rm -rf 'a b' 'it'\\''s'`]);
    expect(expandGit(['nuke', 'dist'], context({ nuke: '!rm -rf' })).shellTexts).toEqual(['rm -rf dist']);
  });

  it('should stop expanding aliases that refer to each other', () => {
    expect(git('a', context({ a: 'b', b: 'a' })).commands).toEqual([['git', 'a']]);
    expect(git('empty', context({ empty: '' })).commands).toEqual([['git']]);
  });

  it('should collect commands git runs itself', () => {
    expect(expandGit(['rebase', '-x', 'make test', '--exec=npm test', '-xls', 'main'], context()).shellTexts).toEqual(['make test', 'npm test', 'ls']);
    expect(expandGit(['submodule', 'foreach', '--recursive', 'git reset --hard'], context()).shellTexts).toEqual(['git reset --hard']);
    expect(expandGit(['bisect', 'run', 'npm', 'test'], context()).commandWords).toEqual([['npm', 'test']]);
    expect(expandGit(['bisect', 'start'], context()).commandWords).toEqual([]);
  });
});
