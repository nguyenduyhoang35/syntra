import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, normalize, sep } from 'node:path';
import { doctor, readManifest, rollback, type DoctorReport } from '../installer';
import type { AdapterId } from '../registry';
import { readProjectFile } from '../shared/project-fs';
import { keepApprovalsFrom, PACK_APPROVALS } from './packs';

/**
 * A workspace is a folder holding several sibling git repositories (a backend, a web app, services).
 * Each repository stays an independent Syntra project: its own stack, selection, gates, manifest,
 * rollback history and pack approvals. The workspace only finds them and runs one command on each.
 */
export const WORKSPACE_FILE = '.syntra/workspace.json';

export interface WorkspaceRepo {
  /** Path relative to the workspace folder, with `/`; `.` for the folder itself. */
  name: string;
  root: string;
}

export interface Workspace {
  dir: string;
  /** `listed`: from the workspace file; `discovered`: the git work trees one level down. */
  source: 'listed' | 'discovered';
  repos: WorkspaceRepo[];
}

export type RepoOutcome<T> = { repo: WorkspaceRepo; ok: true; value: T } | { repo: WorkspaceRepo; ok: false; error: string };

/** A git work tree: `.git` is a directory, or a file pointing at one (linked worktrees, submodules). */
export const isWorkTree = (dir: string): boolean => existsSync(join(dir, '.git'));

const isDirectory = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

function refuse(reason: string): never {
  throw new Error(`Invalid ${WORKSPACE_FILE}: ${reason}`);
}

function listedEntries(text: string): string[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    refuse('not valid JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) refuse('expected an object { "repos": [...] }');
  const unknown = Object.keys(value).filter((key) => key !== 'repos');
  if (unknown.length) refuse(`unknown key(s) ${unknown.join(', ')}; only "repos" is allowed`);
  const repos = (value as { repos?: unknown }).repos;
  if (!Array.isArray(repos) || repos.length === 0) refuse('"repos" must be a non-empty list of folder paths');
  if (!repos.every((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')) refuse('every entry of "repos" must be a folder path');
  return repos;
}

function listedRepo(dir: string, entry: string): WorkspaceRepo {
  const path = normalize(entry.trim());
  if (isAbsolute(entry) || path === '..' || path.startsWith(`..${sep}`)) refuse(`"${entry}" is outside the workspace folder`);
  const root = join(dir, path);
  if (!isWorkTree(root)) refuse(`"${entry}" is not a git work tree`);
  return { name: path.split(sep).join('/'), root };
}

function listedRepos(dir: string, text: string): WorkspaceRepo[] {
  const repos = listedEntries(text).map((entry) => listedRepo(dir, entry));
  const seen = new Set<string>();
  for (const repo of repos) {
    if (seen.has(repo.name)) refuse(`"${repo.name}" is listed twice`);
    seen.add(repo.name);
  }
  return repos;
}

/** Child folders that are git work trees; hidden folders and node_modules are never repositories here. */
function discoveredRepos(dir: string): WorkspaceRepo[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
    .map((entry) => ({ name: entry.name, root: join(dir, entry.name) }))
    .filter((repo) => isWorkTree(repo.root))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function discoverWorkspace(dir: string): Workspace {
  if (!isDirectory(dir)) throw new Error(`Workspace ${dir} is not a directory`);
  const file = join(dir, WORKSPACE_FILE);
  if (existsSync(file)) return { dir, source: 'listed', repos: listedRepos(dir, readFileSync(file, 'utf8')) };
  return { dir, source: 'discovered', repos: discoveredRepos(dir) };
}

/** The repositories named with `--repo` (workspace order kept), or all of them. */
export function selectRepos(workspace: Workspace, names?: readonly string[]): WorkspaceRepo[] {
  if (!names?.length) return workspace.repos;
  const known = new Set(workspace.repos.map((repo) => repo.name));
  const unknown = names.filter((name) => !known.has(name));
  if (unknown.length) throw new Error(`Not in this workspace: ${unknown.join(', ')}. Repositories: ${[...known].join(', ') || 'none'}`);
  return workspace.repos.filter((repo) => names.includes(repo.name));
}

/** Runs `action` on every repository; one that throws is recorded and the others still run. */
export function eachRepo<T>(repos: readonly WorkspaceRepo[], action: (repo: WorkspaceRepo) => T): RepoOutcome<T>[] {
  return repos.map((repo) => {
    try {
      return { repo, ok: true, value: action(repo) };
    } catch (error) {
      return { repo, ok: false, error: (error as Error).message };
    }
  });
}

/** The hosts and profile a repository was set up with, or null when it was never set up. */
export function installedSetup(repo: WorkspaceRepo): { adapters: AdapterId[]; profileId: string } | null {
  const manifest = readManifest(repo.root);
  return manifest ? { adapters: Object.keys(manifest.adapters) as AdapterId[], profileId: manifest.profile } : null;
}

export const checkRepo = (repo: WorkspaceRepo): DoctorReport => doctor(repo.root);

export interface RepoRollback {
  transactionId: string;
  restored: number;
  removed: number;
  /** Pack approvals the rollback took away: a person's decision is never restored by a rollback. */
  withdrawn: string[];
}

export function rollbackRepo(repo: WorkspaceRepo, force: boolean): RepoRollback {
  const approvals = readProjectFile(repo.root, PACK_APPROVALS)?.toString('utf8') ?? null;
  const result = rollback(repo.root, { force });
  const withdrawn = keepApprovalsFrom(repo.root, approvals);
  return { transactionId: result.transactionId, restored: result.restored.length, removed: result.removed.length, withdrawn };
}
