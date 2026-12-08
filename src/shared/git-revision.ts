import { spawnSync } from 'node:child_process';

export type RevisionFiles = { ok: true; commit: string; files: Map<string, string> } | { ok: false; error: string };

const MAX_BUFFER = 512 * 1024 * 1024;

function git(root: string, args: string[], input?: string): { ok: true; output: Buffer } | { ok: false; error: string } {
  const result = spawnSync('git', ['-C', root, ...args], { maxBuffer: MAX_BUFFER, ...(input === undefined ? {} : { input }) });
  if (result.status === 0) return { ok: true, output: result.stdout };
  const detail = result.error?.message ?? result.stderr?.toString('utf8').trim();
  return { ok: false, error: detail || `git ${args[0]} exited with ${String(result.status)}` };
}

/** Blobs of `git ls-tree -r -z`: `<mode> <type> <object>\t<path>`; submodules and links to commits are left out. */
function blobs(listing: Buffer): Array<{ object: string; path: string }> {
  return listing
    .toString('utf8')
    .split('\0')
    .flatMap((entry) => {
      const tab = entry.indexOf('\t');
      const [, type, object] = entry.slice(0, tab).split(' ');
      return tab > 0 && type === 'blob' && object ? [{ object, path: entry.slice(tab + 1) }] : [];
    });
}

/** Splits `git cat-file --batch` output: `<object> blob <size>\n<content>\n` per object, in request order. */
function parseBatch(output: Buffer, paths: readonly string[]): Map<string, string> {
  const files = new Map<string, string>();
  let offset = 0;
  for (const path of paths) {
    const headerEnd = output.indexOf(0x0a, offset);
    const header = output.subarray(offset, headerEnd).toString('utf8').split(' ');
    const size = Number(header[2]);
    files.set(path, output.subarray(headerEnd + 1, headerEnd + 1 + size).toString('utf8'));
    offset = headerEnd + 1 + size + 1;
  }
  return files;
}

/**
 * The files of a committed revision whose path `select` accepts, read with git (no shell). `ref` is a
 * branch, tag or commit; one starting with `-` is refused so it cannot be read as an option.
 */
export function readRevisionFiles(root: string, ref: string, select: (path: string) => boolean): RevisionFiles {
  if (!ref || ref.startsWith('-')) return { ok: false, error: `"${ref}" is not a revision` };
  const commit = git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  if (!commit.ok) return { ok: false, error: `cannot resolve ${ref}: ${commit.error}` };
  const sha = commit.output.toString('utf8').trim();
  const listing = git(root, ['ls-tree', '-r', '-z', sha]);
  if (!listing.ok) return listing;
  const wanted = blobs(listing.output).filter(({ path }) => select(path));
  if (!wanted.length) return { ok: true, commit: sha, files: new Map() };
  const contents = git(root, ['cat-file', '--batch'], wanted.map(({ object }) => `${object}\n`).join(''));
  if (!contents.ok) return contents;
  return { ok: true, commit: sha, files: parseBatch(contents.output, wanted.map(({ path }) => path)) };
}

/**
 * Files of the working tree that git would commit: tracked plus untracked files that are not ignored.
 * Null when `root` is not inside a git work tree.
 */
export function workingTreeFiles(root: string): string[] | null {
  const listing = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  if (!listing.ok) return null;
  return [...new Set(listing.output.toString('utf8').split('\0').filter(Boolean))].sort();
}

const lines = (output: Buffer): string[] => output.toString('utf8').split('\0').filter(Boolean);

/** The full commit id `ref` names, or null. Refs starting with `-` are refused. */
export function resolveCommit(root: string, ref: string): string | null {
  if (!ref || ref.startsWith('-')) return null;
  const commit = git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  return commit.ok ? commit.output.toString('utf8').trim() : null;
}

/**
 * Whether `later` is `earlier` itself, or `earlier` plus commits that change only paths under `prefix`.
 * Used to accept a candidate that only adds approval files to the commit a person approved.
 */
export function onlyChangedUnder(root: string, earlier: string, later: string, prefix: string): boolean {
  if (earlier === later) return true;
  if (!/^[0-9a-f]{40,64}$/.test(earlier) || !/^[0-9a-f]{40,64}$/.test(later)) return false;
  if (!git(root, ['merge-base', '--is-ancestor', earlier, later]).ok) return false;
  const changed = git(root, ['diff', '--name-only', '-z', '--no-renames', earlier, later, '--']);
  return changed.ok && lines(changed.output).every((path) => path.startsWith(prefix));
}

/** Paths that differ from `HEAD` in the index or the working tree, untracked ones included. Null outside a work tree. */
export function uncommittedPaths(root: string): string[] | null {
  const status = git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames']);
  return status.ok ? lines(status.output).map((entry) => entry.slice(3)) : null;
}

/** `host/owner/name` from a remote URL (https, ssh or scp form), or null. */
export function repositoryFromUrl(url: string): string | null {
  const match = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return match ? `${match[1]!.toLowerCase()}/${match[2]!}/${match[3]!}` : null;
}

/** The repository identity: `GITHUB_REPOSITORY` in GitHub Actions, else the `origin` remote. Null when neither is known. */
export function repositoryIdentity(root: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.GITHUB_REPOSITORY) return `${(env.GITHUB_SERVER_URL ?? 'https://github.com').replace(/^https?:\/\//, '').toLowerCase()}/${env.GITHUB_REPOSITORY}`;
  const remote = git(root, ['remote', 'get-url', 'origin']);
  return remote.ok ? repositoryFromUrl(remote.output.toString('utf8')) : null;
}
