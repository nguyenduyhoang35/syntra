import { isAbsolute, resolve } from 'node:path';
import { parseShell } from './shell-parser';
import { UNKNOWN } from './shell-text';

/** Where aliases that are not on the command line come from. */
export interface GitContext {
  /** Directory git runs in; null when only known at run time, undefined when files are not read. */
  cwd: string | null | undefined;
  /** Aliases set earlier in the same command line (`git config alias.x …`), by lower-cased name. */
  sessionAliases: Map<string, string>;
  /** Alias from the git config files for `cwd` (null: only user and system config). */
  aliasFromConfig(name: string, cwd: string | null): string | undefined;
}

export interface GitExpansion {
  /** Normalised git commands, each starting with `git`: global options removed, aliases and abbreviations expanded. */
  commands: string[][];
  /** Shell command lines git runs (`!` aliases, `rebase --exec`, `submodule foreach`). */
  shellTexts: string[];
  /** Commands git runs directly (`bisect run`). */
  commandWords: string[][];
  /** Alias names that could not be looked up because the repository is only known at run time. */
  unresolved: string[];
}

const MAX_ALIAS_DEPTH = 8;
const VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--super-prefix', '--attr-source']);
const FLAG_OPTIONS = new Set([
  '-p', '--paginate', '-P', '--no-pager', '--bare', '--no-replace-objects', '--no-lazy-fetch', '--no-optional-locks', '--no-advice',
  '--literal-pathspecs', '--glob-pathspecs', '--noglob-pathspecs', '--icase-pathspecs', '--exec-path', '--html-path', '--man-path', '--info-path',
]);

/** Git ignores aliases that have the name of one of its own commands. */
const BUILTINS = new Set(
  `add am annotate apply archive bisect blame branch bundle cat-file check-attr check-ignore check-mailmap check-ref-format checkout
  checkout-index cherry cherry-pick clean clone column commit commit-graph commit-tree config count-objects credential describe diff
  diff-files diff-index diff-tree difftool fast-export fast-import fetch fetch-pack filter-branch fmt-merge-msg for-each-ref
  format-patch fsck gc grep hash-object help index-pack init interpret-trailers log ls-files ls-remote ls-tree mailinfo mailsplit
  maintenance merge merge-base merge-file merge-tree mergetool mktag mktree multi-pack-index mv name-rev notes pack-objects pack-refs
  prune pull push range-diff read-tree rebase reflog remote repack replace rerere reset restore rev-list rev-parse revert rm
  send-pack shortlog show show-branch show-ref sparse-checkout stash status stripspace submodule switch symbolic-ref tag
  update-index update-ref var verify-commit verify-pack verify-tag version whatchanged worktree write-tree`.split(/\s+/),
);

/** Long options per subcommand, so an unambiguous prefix (`--har`) can be read as the option git takes it for. */
const LONG_OPTIONS: Record<string, string[]> = {
  push: ['--force', '--force-with-lease', '--force-if-includes', '--all', '--branches', '--mirror', '--tags', '--follow-tags', '--delete',
    '--dry-run', '--prune', '--set-upstream', '--no-verify', '--verify', '--atomic', '--porcelain', '--progress', '--quiet', '--verbose',
    '--repo', '--receive-pack', '--exec', '--push-option', '--signed', '--thin', '--recurse-submodules', '--ipv4', '--ipv6'],
  reset: ['--hard', '--soft', '--mixed', '--merge', '--keep', '--quiet', '--refresh', '--no-refresh', '--patch', '--intent-to-add',
    '--pathspec-from-file', '--pathspec-file-nul', '--recurse-submodules'],
  clean: ['--force', '--dry-run', '--quiet', '--exclude', '--interactive'],
  checkout: ['--force', '--quiet', '--progress', '--merge', '--ours', '--theirs', '--detach', '--track', '--orphan', '--patch',
    '--ignore-skip-worktree-bits', '--ignore-other-worktrees', '--overwrite-ignore', '--conflict', '--recurse-submodules',
    '--pathspec-from-file', '--overlay', '--no-overlay', '--guess'],
  branch: ['--delete', '--force', '--move', '--copy', '--list', '--all', '--remotes', '--verbose', '--quiet', '--track',
    '--set-upstream-to', '--unset-upstream', '--contains', '--merged', '--no-merged', '--sort', '--show-current', '--edit-description',
    '--color', '--column', '--points-at', '--format', '--create-reflog', '--ignore-case', '--abbrev', '--omit-empty', '--recurse-submodules'],
  switch: ['--create', '--force-create', '--detach', '--guess', '--force', '--discard-changes', '--merge', '--conflict', '--quiet',
    '--progress', '--track', '--orphan', '--ignore-other-worktrees', '--recurse-submodules'],
  restore: ['--source', '--staged', '--worktree', '--patch', '--quiet', '--progress', '--ours', '--theirs', '--merge', '--conflict',
    '--ignore-unmerged', '--ignore-skip-worktree-bits', '--recurse-submodules', '--overlay', '--pathspec-from-file'],
  rm: ['--force', '--dry-run', '--cached', '--ignore-unmatch', '--quiet', '--sparse', '--pathspec-from-file', '--recursive'],
  stash: ['--include-untracked', '--all', '--keep-index', '--patch', '--staged', '--quiet', '--message', '--index'],
};

/** Short options that take a value, per subcommand: a cluster such as `-fd` is split up to the first of these. */
const SHORT_VALUE_LETTERS: Record<string, string> = { push: 'o', reset: '', clean: 'e', checkout: 'bB', branch: 'u', switch: 'cC', restore: 's', rm: '', stash: 'm' };
const PUSH_VALUE_OPTIONS = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);

function expandLongOption(option: string, table: readonly string[]): string {
  const [name = '', value] = option.split(/=(.*)/s);
  if (table.includes(name)) return option;
  // The shortest candidate is the stricter reading when the prefix is ambiguous (git then refuses to run).
  const full = table.filter((candidate) => candidate.startsWith(name)).sort((a, b) => a.length - b.length)[0];
  if (!full) return option;
  return value === undefined ? full : `${full}=${value}`;
}

function splitCluster(option: string, valueLetters: string): string[] {
  const parts: string[] = [];
  for (let index = 1; index < option.length; index += 1) {
    const letter = option[index]!;
    parts.push(`-${letter}`);
    if (valueLetters.includes(letter)) {
      if (index + 1 < option.length) parts.push(option.slice(index + 1));
      break;
    }
  }
  return parts;
}

function normaliseOption(action: string, option: string): string[] {
  const table = LONG_OPTIONS[action];
  const valueLetters = SHORT_VALUE_LETTERS[action];
  if (table && option.startsWith('--') && option.length > 2) return [expandLongOption(option, table)];
  if (valueLetters !== undefined && /^-[A-Za-z]{2,}/.test(option)) return splitCluster(option, valueLetters);
  return [option];
}

/** Destination branches of push refspecs (`+x`, `src:dst`, `refs/heads/x`), and `--force` for a forced one. */
function pushExtras(options: readonly string[]): string[] {
  const positionals = options.filter((option, index) => !option.startsWith('-') && !PUSH_VALUE_OPTIONS.has(options[index - 1] ?? ''));
  const extras = new Set<string>();
  for (const refspec of positionals.slice(1)) {
    if (refspec.startsWith('+')) extras.add('--force');
    const spec = refspec.replace(/^\+/, '');
    const destination = (spec.includes(':') ? spec.slice(spec.indexOf(':') + 1) : spec).replace(/^refs\/heads\//, '');
    if (destination && destination !== refspec) extras.add(destination);
  }
  return [...extras];
}

/** `branch -d --force` and similar spellings of `-D`. */
function branchExtras(options: readonly string[]): string[] {
  const deletes = options.some((option) => option === '-d' || option === '--delete');
  const forces = options.some((option) => option === '-f' || option === '--force');
  return deletes && forces ? ['-D'] : [];
}

export function normaliseGitOptions(action: string, options: readonly string[]): string[] {
  const separator = options.indexOf('--');
  const head = separator < 0 ? options : options.slice(0, separator);
  const tail = separator < 0 ? [] : options.slice(separator);
  const normalised = [...head.flatMap((option) => normaliseOption(action, option)), ...tail];
  if (action === 'push') return [...normalised, ...pushExtras(normalised)];
  if (action === 'branch') return [...normalised, ...branchExtras(normalised)];
  return normalised;
}

interface GlobalOptions {
  rest: string[];
  cwd: string | null | undefined;
  inlineAliases: Map<string, string>;
}

function changeDirectory(cwd: string | null | undefined, target: string): string | null | undefined {
  if (target.includes(UNKNOWN)) return null;
  if (isAbsolute(target)) return cwd === undefined ? undefined : target;
  return typeof cwd === 'string' ? resolve(cwd, target) : cwd;
}

/** Removes git's own options (`-C dir`, `-c key=value`, `--no-pager` …) in front of the subcommand. */
function readGlobalOptions(args: readonly string[], cwd: string | null | undefined, inherited: Map<string, string>): GlobalOptions {
  const rest = [...args];
  const inlineAliases = new Map(inherited);
  let dir = cwd;
  while (rest[0]?.startsWith('-')) {
    const [option = '', inline] = rest[0].startsWith('--') ? rest[0].split(/=(.*)/s) : [rest[0]];
    if (!VALUE_OPTIONS.has(option) && !FLAG_OPTIONS.has(option)) break;
    const takesValue = VALUE_OPTIONS.has(option) && inline === undefined;
    const value = takesValue ? rest[1] ?? '' : inline ?? '';
    if (option === '-C') dir = changeDirectory(dir, value);
    const alias = option === '-c' ? /^alias\.([^=]+)=([\s\S]*)$/i.exec(value) : null;
    if (alias) inlineAliases.set(alias[1]!.toLowerCase(), alias[2]!);
    rest.splice(0, takesValue ? 2 : 1);
  }
  return { rest, cwd: dir, inlineAliases };
}

/** `git config [--global] alias.x value` earlier in a command line defines `git x` for the rest of it. */
function recordConfiguredAlias(action: string, options: readonly string[], aliases: Map<string, string>): void {
  if (action !== 'config') return;
  const operands = options.filter((option) => !option.startsWith('-'));
  const at = operands.findIndex((operand) => /^alias\./i.test(operand));
  if (at >= 0 && operands[at + 1] !== undefined) aliases.set(operands[at]!.slice('alias.'.length).toLowerCase(), operands.at(-1)!);
}

function quoteWord(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`;
}

function collectShell(action: string, options: readonly string[], result: GitExpansion): void {
  if (action === 'rebase') {
    options.forEach((option, index) => {
      const body = option === '-x' || option === '--exec' ? options[index + 1] : /^(?:--exec=|-x)(.+)$/s.exec(option)?.[1];
      if (body) result.shellTexts.push(body);
    });
  }
  const foreach = action === 'submodule' ? options.indexOf('foreach') : -1;
  if (foreach >= 0) result.shellTexts.push(options.slice(foreach + 1).filter((option) => !/^(?:--recursive|-q|--quiet)$/.test(option)).join(' '));
  if (action === 'bisect' && options[0] === 'run') result.commandWords.push(options.slice(1));
}

function lookupAlias(action: string, global: GlobalOptions, context: GitContext, result: GitExpansion): string | undefined {
  if (!action || action.startsWith('-') || action.includes(UNKNOWN) || BUILTINS.has(action)) return undefined;
  const name = action.toLowerCase();
  const known = global.inlineAliases.get(name) ?? context.sessionAliases.get(name);
  if (known !== undefined || global.cwd === undefined) return known;
  const found = context.aliasFromConfig(name, global.cwd);
  if (found === undefined && global.cwd === null) result.unresolved.push(action);
  return found;
}

/** Aliases given with `-c alias.x=…` stay in force for the aliases they expand to. */
interface AliasScope {
  context: GitContext;
  inlineAliases: Map<string, string>;
}

function expandInto(args: readonly string[], scope: AliasScope, result: GitExpansion, depth: number): void {
  const { context } = scope;
  const global = readGlobalOptions(args, context.cwd, scope.inlineAliases);
  const [action = '', ...options] = global.rest;
  recordConfiguredAlias(action, options, context.sessionAliases);
  const alias = depth < MAX_ALIAS_DEPTH ? lookupAlias(action, global, context, result) : undefined;
  if (alias === undefined) {
    result.commands.push(action ? ['git', action, ...normaliseGitOptions(action, options)] : ['git']);
    collectShell(action, options, result);
  } else if (alias.startsWith('!')) {
    result.shellTexts.push([alias.slice(1), ...options.map(quoteWord)].join(' '));
  } else {
    const words = parseShell(alias).commands[0]?.words ?? [];
    expandInto([...words, ...options], { context: { ...context, cwd: global.cwd }, inlineAliases: global.inlineAliases }, result, depth + 1);
  }
}

/** What a git command line (the words after `git`) does once options are normalised and aliases expanded. */
export function expandGit(args: readonly string[], context: GitContext): GitExpansion {
  const result: GitExpansion = { commands: [], shellTexts: [], commandWords: [], unresolved: [] };
  expandInto(args, { context, inlineAliases: new Map() }, result, 0);
  return result;
}
