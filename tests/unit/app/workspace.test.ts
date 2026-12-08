import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverWorkspace, eachRepo, selectRepos, WORKSPACE_FILE } from '../../../src/app/workspace';
import { writeTree } from '../../helpers/fs-tree';

const names = (dir: string) => discoverWorkspace(dir).repos.map((repo) => repo.name);

describe('discoverWorkspace', () => {
  it('should find the git work trees one level down, sorted, and skip hidden, node_modules and plain folders', () => {
    const dir = writeTree({
      'web-app/.git/HEAD': 'ref: refs/heads/main\n',
      'api-service/.git/HEAD': 'ref: refs/heads/main\n',
      'linked-tree/.git': 'gitdir: ../api-service/.git/worktrees/linked\n',
      'notes/readme.md': '',
      '.hidden-repo/.git/HEAD': '',
      'node_modules/.git/HEAD': '',
      'api-service/nested/.git/HEAD': '',
      '.git/HEAD': '',
    });

    const workspace = discoverWorkspace(dir);

    expect(workspace.source).toBe('discovered');
    expect(workspace.repos.map((repo) => repo.name)).toEqual(['api-service', 'linked-tree', 'web-app']);
    expect(workspace.repos[0]!.root).toBe(join(dir, 'api-service'));
  });

  it('should take the repositories listed in the workspace file, the parent included only when listed', () => {
    const dir = writeTree({
      '.git/HEAD': '',
      'services/billing/.git/HEAD': '',
      'web-app/.git/HEAD': '',
      'other/.git/HEAD': '',
      [WORKSPACE_FILE]: JSON.stringify({ repos: ['web-app', 'services/billing', '.'] }),
    });

    const workspace = discoverWorkspace(dir);

    expect(workspace.source).toBe('listed');
    expect(workspace.repos.map((repo) => [repo.name, repo.root])).toEqual([
      ['web-app', join(dir, 'web-app')],
      ['services/billing', join(dir, 'services', 'billing')],
      ['.', dir],
    ]);
  });

  it.each([
    ['not JSON', '{'],
    ['an unknown key', JSON.stringify({ repos: ['a'], allow: true })],
    ['no repos', JSON.stringify({})],
    ['an empty list', JSON.stringify({ repos: [] })],
    ['a path outside the workspace', JSON.stringify({ repos: ['../elsewhere'] })],
    ['an absolute path', JSON.stringify({ repos: [join('/', 'abs')] })],
    ['a folder that is not a git work tree', JSON.stringify({ repos: ['plain'] })],
    ['a missing folder', JSON.stringify({ repos: ['missing'] })],
    ['a duplicate', JSON.stringify({ repos: ['a', './a'] })],
    ['a non-string entry', JSON.stringify({ repos: [1] })],
  ])('should refuse a workspace file with %s', (_case, text) => {
    const dir = writeTree({ 'a/.git/HEAD': '', 'plain/readme.md': '', [WORKSPACE_FILE]: text });

    expect(() => discoverWorkspace(dir)).toThrow(/workspace/i);
  });

  it('should refuse a folder that does not exist and report an empty workspace as such', () => {
    expect(() => discoverWorkspace(join(writeTree({}), 'missing'))).toThrow(/not a directory/);
    expect(names(writeTree({ 'plain/readme.md': '' }))).toEqual([]);
  });
});

describe('selectRepos', () => {
  const dir = writeTree({ 'api-service/.git/HEAD': '', 'web-app/.git/HEAD': '' });

  it('should keep every repository by default and the named ones in workspace order otherwise', () => {
    const workspace = discoverWorkspace(dir);

    expect(selectRepos(workspace).map((repo) => repo.name)).toEqual(['api-service', 'web-app']);
    expect(selectRepos(workspace, ['web-app']).map((repo) => repo.name)).toEqual(['web-app']);
  });

  it('should refuse a name that is not in the workspace and list the known ones', () => {
    expect(() => selectRepos(discoverWorkspace(dir), ['mobile'])).toThrow(/mobile.*api-service, web-app/);
  });
});

describe('eachRepo', () => {
  it('should run every repository and keep going after one fails', () => {
    const dir = writeTree({ 'a/.git/HEAD': '', 'b/.git/HEAD': '', 'c/.git/HEAD': '' });
    mkdirSync(join(dir, 'a', 'src'), { recursive: true });
    writeFileSync(join(dir, 'a', 'src', 'x.ts'), '');
    const seen: string[] = [];

    const outcomes = eachRepo(discoverWorkspace(dir).repos, (repo) => {
      seen.push(repo.name);
      if (repo.name === 'b') throw new Error('broken');
      return repo.name.toUpperCase();
    });

    expect(seen).toEqual(['a', 'b', 'c']);
    expect(outcomes.map((outcome) => [outcome.repo.name, outcome.ok, outcome.ok ? outcome.value : outcome.error])).toEqual([
      ['a', true, 'A'],
      ['b', false, 'broken'],
      ['c', true, 'C'],
    ]);
  });
});
