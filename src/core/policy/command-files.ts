import { readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { UNKNOWN } from './shell-text';

/** Scripts larger than this are not read; running one needs approval. */
export const MAX_SCRIPT_BYTES = 256 * 1024;
const BINARY_PROBE_BYTES = 8192;
const MAX_INCLUDE_DEPTH = 3;

export type ScriptFile =
  | { kind: 'text'; text: string }
  | { kind: 'missing' }
  | { kind: 'binary' }
  | { kind: 'unreadable'; reason: string };

export type PackageScripts =
  | { kind: 'scripts'; dir: string; scripts: Record<string, string> }
  | { kind: 'none' }
  | { kind: 'unreadable'; reason: string };

/** `target` resolved against `cwd`; null when either is only known at run time. */
export function resolveDirectory(cwd: string | null, target: string): string | null {
  if (target.includes(UNKNOWN)) return null;
  if (isAbsolute(target)) return target;
  return cwd === null ? null : resolve(cwd, target);
}

function isMissing(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

function readScriptFile(path: string): ScriptFile {
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return { kind: 'missing' };
    if (stat.size > MAX_SCRIPT_BYTES) return { kind: 'unreadable', reason: `is larger than ${MAX_SCRIPT_BYTES / 1024} KB` };
    const buffer = readFileSync(path);
    if (buffer.subarray(0, BINARY_PROBE_BYTES).includes(0)) return { kind: 'binary' };
    return { kind: 'text', text: buffer.toString('utf8') };
  } catch (error) {
    return isMissing(error) ? { kind: 'missing' } : { kind: 'unreadable', reason: 'cannot be read' };
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Reads each file at most once per command check, with the size cap applied. */
export class FileCache {
  private readonly files = new Map<string, ScriptFile>();

  read(path: string): ScriptFile {
    let file = this.files.get(path);
    if (!file) {
      file = readScriptFile(path);
      this.files.set(path, file);
    }
    return file;
  }

  text(path: string): string | undefined {
    const file = this.read(path);
    return file.kind === 'text' ? file.text : undefined;
  }
}

function scriptsOf(text: string, dir: string): PackageScripts {
  try {
    const scripts = (JSON.parse(text) as { scripts?: unknown }).scripts;
    if (!scripts || typeof scripts !== 'object') return { kind: 'none' };
    const entries = Object.entries(scripts).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
    return { kind: 'scripts', dir, scripts: Object.fromEntries(entries) };
  } catch {
    return { kind: 'none' };
  }
}

/** Scripts of the nearest `package.json` at or above `cwd`, as npm, pnpm, yarn and bun find it. */
export function packageScripts(files: FileCache, cwd: string): PackageScripts {
  for (let dir = cwd; ; dir = dirname(dir)) {
    const file = files.read(join(dir, 'package.json'));
    if (file.kind === 'text') return scriptsOf(file.text, dir);
    if (file.kind === 'unreadable' || file.kind === 'binary') return { kind: 'unreadable', reason: `package.json in ${dir} cannot be read` };
    if (dirname(dir) === dir) return { kind: 'none' };
  }
}

const VALUE_ESCAPES: Record<string, string> = { n: '\n', t: '\t', b: '\b', '"': '"', '\\': '\\' };

/** A git config value: quotes removed, escapes applied, trailing comment and spaces dropped. */
function configValue(raw: string): string {
  let value = '';
  let quoted = false;
  let pending = '';
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]!;
    if (char === '\\') {
      value += pending + (VALUE_ESCAPES[raw[index + 1] ?? ''] ?? '');
      pending = '';
      index += 1;
    } else if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '#' || char === ';')) break;
    else if (!quoted && /\s/.test(char)) pending += char;
    else {
      value += pending + char;
      pending = '';
    }
  }
  return value.replace(/^\s+/, '');
}

interface ConfigEntry {
  key: string;
  value: string;
}

const SECTION = /^\[\s*([^\]\s"]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/;
const KEY_LINE = /^([A-Za-z][\w-]*)\s*(?:=(.*))?$/;

function configSection(line: string): string | undefined {
  const match = SECTION.exec(line);
  if (!match) return undefined;
  const name = match[1]!.toLowerCase();
  return match[2] === undefined ? name : `${name}.${match[2].replace(/\\(.)/g, '$1')}`;
}

/** `key = value` entries of a git config text, with lower-cased section and key names. */
export function parseGitConfig(text: string): ConfigEntry[] {
  const entries: ConfigEntry[] = [];
  let section = '';
  for (const raw of text.replace(/\\\r?\n/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#') || line.startsWith(';')) continue;
    const header = configSection(line);
    if (header !== undefined) section = header;
    const entry = header === undefined ? KEY_LINE.exec(line) : null;
    if (entry) entries.push({ key: `${section}.${entry[1]!.toLowerCase()}`, value: entry[2] === undefined ? 'true' : configValue(entry[2]) });
  }
  return entries;
}

function isIncludeKey(key: string): boolean {
  return key === 'include.path' || (key.startsWith('includeif.') && key.endsWith('.path'));
}

function includeTarget(value: string, file: string, home: string | undefined): string | undefined {
  if (value.startsWith('~/')) return home ? join(home, value.slice(2)) : undefined;
  return isAbsolute(value) ? value : resolve(dirname(file), value);
}

/** Entries of a config file with its includes spliced in where they appear (every `includeIf` is followed). */
function configEntries(files: FileCache, file: string, home: string | undefined, depth = 0): ConfigEntry[] {
  const text = files.text(file);
  if (text === undefined) return [];
  return parseGitConfig(text).flatMap((entry) => {
    const target = isIncludeKey(entry.key) && depth < MAX_INCLUDE_DEPTH ? includeTarget(entry.value, file, home) : undefined;
    return target ? [entry, ...configEntries(files, target, home, depth + 1)] : [entry];
  });
}

function gitDirOf(files: FileCache, cwd: string): string | undefined {
  for (let dir = cwd; ; dir = dirname(dir)) {
    const dotGit = join(dir, '.git');
    if (isDirectory(dotGit)) return dotGit;
    const pointer = /^gitdir:\s*(.+)$/m.exec(files.text(dotGit) ?? '');
    if (pointer) return resolve(dir, pointer[1]!.trim());
    if (dirname(dir) === dir) return undefined;
  }
}

/** Repository config files for `cwd`, lowest precedence first (shared config, then the worktree's). */
function repositoryConfigFiles(files: FileCache, cwd: string): string[] {
  const gitDir = gitDirOf(files, cwd);
  if (!gitDir) return [];
  const common = files.text(join(gitDir, 'commondir'))?.trim();
  return [join(common ? resolve(gitDir, common) : gitDir, 'config'), join(gitDir, 'config.worktree')];
}

function userConfigFiles(env: Record<string, string | undefined>): string[] {
  if (env.GIT_CONFIG_GLOBAL) return [env.GIT_CONFIG_GLOBAL];
  const home = env.HOME;
  const xdg = env.XDG_CONFIG_HOME ? join(env.XDG_CONFIG_HOME, 'git', 'config') : home ? join(home, '.config', 'git', 'config') : undefined;
  return [xdg, home ? join(home, '.gitconfig') : undefined].filter((file): file is string => file !== undefined);
}

/**
 * The value of `alias.<name>` from the system, user and repository git config, later files winning as
 * in git. `cwd` null means the repository is not known: only system and user config are read.
 */
export function gitAliasFromConfig(files: FileCache, cwd: string | null, env: Record<string, string | undefined>, name: string): string | undefined {
  const sources = ['/etc/gitconfig', ...userConfigFiles(env), ...(cwd === null ? [] : repositoryConfigFiles(files, cwd))];
  const key = `alias.${name.toLowerCase()}`;
  const entries = sources.flatMap((file) => configEntries(files, file, env.HOME));
  return entries.filter((entry) => entry.key === key).at(-1)?.value;
}
