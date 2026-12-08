import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writeTree } from './fs-tree';

/**
 * A temporary git repository with `files` committed on `main`. `write` and `remove` change the working
 * tree; `commit` records it. Commits are unsigned and use a placeholder identity.
 */
export function gitRepository(files: Record<string, string>, prefix = 'git-repo-') {
  const root = writeTree(files, prefix);
  const git = (...args: string[]) => spawnSync('git', ['-C', root, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
  git('init', '-q');
  git('checkout', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'base', '--allow-empty');
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const remove = (path: string) => rmSync(join(root, path), { force: true });
  const commit = (message: string) => {
    git('add', '-A');
    git('commit', '-qm', message);
  };
  return { root, git, write, remove, commit };
}
