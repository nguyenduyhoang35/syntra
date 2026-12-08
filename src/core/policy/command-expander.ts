import { join } from 'node:path';
import { FileCache, gitAliasFromConfig, resolveDirectory } from './command-files';
import { PACKAGE_RUNNER_SPEC, WRAPPERS, unwrap, xargsReplacement } from './command-wrappers';
import { expandGit } from './git-command';
import { packageRun } from './package-scripts';
import { parseShell, type ParsedShell, type ShellCommand } from './shell-parser';
import { UNKNOWN } from './shell-text';

/** What a command line runs, as far as it can be known without running it. */
export interface CommandAnalysis {
  /** Token lists of every simple command found, including those inside scripts, aliases and wrappers. */
  segments: string[][];
  /** Shell texts run by the command line (`bash -c` bodies, scripts, package scripts, `$(…)`). */
  texts: string[];
  /** Why parts of the command line could not be checked; empty when everything was followed. */
  unchecked: string[];
}

export interface AnalysisContext {
  /** Directory the command runs in. Without it no script, package.json or git config file is read. */
  cwd?: string;
  /** Environment used for HOME, USER and git config locations; defaults to the process environment. */
  env?: Record<string, string | undefined>;
}

const MAX_DEPTH = 8;
const MAX_COMMANDS = 500;
const MAX_LOOP_PASSES = 16;
const SHELLS = ['sh', 'bash', 'zsh', 'dash', 'ksh', 'mksh', 'ash', 'fish'];
const KEYWORDS = new Set(['then', 'do', 'else', 'elif', 'if', 'while', 'until', '{', '}', '!', 'fi', 'done', 'esac', 'coproc']);
const SHELL_VALUE_OPTIONS = new Set(['-o', '+o', '-O', '+O', '--rcfile', '--init-file']);
const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir']);
const TOOLKIT_BIN = /^create-syntra(?:\.js)?$/;

interface Walk {
  readonly out: CommandAnalysis;
  readonly files: FileCache;
  readonly env: Record<string, string | undefined>;
  /** False when no working directory was given: files are then never read. */
  readonly readsFiles: boolean;
  readonly gitAliases: Map<string, string>;
  count: number;
}

interface Place {
  /** Working directory; null when only known at run time or when files are not read. */
  cwd: string | null;
  depth: number;
}

type Handler = (words: string[], command: ShellCommand, walk: Walk, place: Place) => void;

function note(walk: Walk, reason: string): void {
  if (!walk.out.unchecked.includes(reason)) walk.out.unchecked.push(reason);
}

function deeper(place: Place): Place {
  return { cwd: place.cwd, depth: place.depth + 1 };
}

function emptyCommand(words: string[] = []): ShellCommand {
  return { words, redirects: [], input: '', nested: [], pipedFrom: null };
}

/** Basename, lower-cased, without `.exe`: `/usr/bin/GIT.exe` runs git. */
function programName(word: string): string {
  return word.slice(Math.max(word.lastIndexOf('/'), word.lastIndexOf('\\')) + 1).replace(/\.exe$/i, '').toLowerCase();
}

function emit(walk: Walk, words: readonly string[]): void {
  walk.out.segments.push([...words]);
  const program = programName(words[0]!);
  if (program !== words[0]) walk.out.segments.push([program, ...words.slice(1)]);
}

function expandTilde(path: string, home: string | undefined): string {
  if (path !== '~' && !path.startsWith('~/')) return path;
  return home ? join(home, path.slice(2)) : UNKNOWN;
}

function initialEnv(walk: Walk, place: Place): Record<string, string> {
  const env: Record<string, string> = { PWD: place.cwd ?? UNKNOWN };
  if (walk.env.HOME) env.HOME = walk.env.HOME;
  if (walk.env.USER) env.USER = walk.env.USER;
  return env;
}

function expandParsed(parsed: ParsedShell, walk: Walk, place: Place): void {
  for (const command of parsed.commands) {
    expandCommand(command.words, command, walk, place);
    for (const inner of command.nested) expandText(inner, walk, deeper(place));
  }
}

/** Follows every command of a shell text. `for` loops are run once per value, up to a cap. */
function expandText(text: string, walk: Walk, place: Place): void {
  if (!text.trim()) return;
  if (place.depth > MAX_DEPTH) return note(walk, 'commands are nested too deeply to check');
  if (place.depth > 0) walk.out.texts.push(text);
  const first = parseShell(text, initialEnv(walk, place), 0);
  if (first.incomplete) note(walk, 'has an unclosed quote, bracket or here-document');
  const longest = Math.max(1, ...first.loops);
  const passes = Array.from({ length: Math.min(longest, MAX_LOOP_PASSES) }, (_, pass) => pass);
  if (longest > MAX_LOOP_PASSES) passes.push(-1);
  for (const pass of passes) {
    const parsed = pass === 0 ? first : parseShell(text, initialEnv(walk, place), pass);
    expandParsed(parsed, walk, { ...place });
  }
}

/** Follows one simple command: records it, then what it runs through wrappers, shells, scripts and aliases. */
function expandCommand(input: readonly string[], command: ShellCommand, walk: Walk, place: Place): void {
  const start = input.findIndex((word) => !KEYWORDS.has(word));
  if (start < 0) return;
  const words = input.slice(start);
  walk.count += 1;
  if (walk.count > MAX_COMMANDS) return note(walk, `has more than ${MAX_COMMANDS} commands to check`);
  emit(walk, words);
  if (words[0]!.includes(UNKNOWN)) note(walk, 'runs a command whose name is only known when it runs');
  const handler = HANDLERS.get(programName(words[0]!));
  if (handler) handler(words, command, walk, place);
  else if (words[0]!.includes('/')) runScript(words[0]!, 'path', walk, place);
}

function changeDirectory(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  const [target] = words.slice(1).filter((word) => !/^-[LPe@]+$/.test(word));
  if (programName(words[0]!) === 'popd' || target === '-') place.cwd = null;
  else if (target === undefined) place.cwd = walk.env.HOME ?? null;
  else place.cwd = resolveDirectory(place.cwd, expandTilde(target, walk.env.HOME));
}

function wrapper(words: string[], command: ShellCommand, walk: Walk, place: Place): void {
  const unwrapped = unwrap(words, WRAPPERS[programName(words[0]!)]!);
  const inner = unwrapped.directory === undefined ? place : { ...place, cwd: resolveDirectory(place.cwd, unwrapped.directory) };
  for (const text of unwrapped.texts) expandText([text, ...unwrapped.command].join(' '), walk, deeper(inner));
  if (unwrapped.texts.length > 0 || unwrapped.command.length === 0) return;
  expandCommand(unwrapped.command, command, walk, inner);
  const [only] = unwrapped.command;
  if (unwrapped.command.length === 1 && /\s/.test(only!)) expandText(only!, walk, deeper(inner));
}

function xargs(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  const { command: inner } = unwrap(words, WRAPPERS.xargs!);
  if (inner.length === 0) return;
  const mark = xargsReplacement(words);
  // Items read from standard input are unknown and may even be options.
  const filled = mark === undefined ? [...inner, UNKNOWN] : inner.map((word) => word.replaceAll(mark, UNKNOWN));
  expandCommand(filled, emptyCommand(filled), walk, place);
}

interface ShellArguments {
  operand: string | undefined;
  commandMode: boolean;
  stdin: boolean;
}

function readShellArguments(words: readonly string[]): ShellArguments {
  let index = 1;
  let commandMode = false;
  let stdin = false;
  while (index < words.length) {
    const word = words[index]!;
    if (word === '--' || word === '-' || !/^[-+]/.test(word)) {
      if (word === '--' || word === '-') index += 1;
      break;
    }
    if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(word) || word === '--command') commandMode = true;
    if (/^-[a-zA-Z]*s[a-zA-Z]*$/.test(word)) stdin = true;
    index += SHELL_VALUE_OPTIONS.has(word) ? 2 : 1;
  }
  return { operand: words[index], commandMode, stdin };
}

function shell(words: string[], command: ShellCommand, walk: Walk, place: Place): void {
  const { operand, commandMode, stdin } = readShellArguments(words);
  if (commandMode) {
    if (operand?.includes(UNKNOWN) && operand.replaceAll(UNKNOWN, '').trim() === '') note(walk, 'runs a shell command line that is only known when it runs');
    else if (operand !== undefined) expandText(operand, walk, deeper(place));
    return;
  }
  if (operand !== undefined && !stdin) return runScript(operand, 'shell', walk, place);
  shellInput(command, walk, place);
}

/** A shell started without `-c` or a script reads its commands from here-documents, redirects or a pipe. */
function shellInput(command: ShellCommand, walk: Walk, place: Place): void {
  const read = command.redirects.find((redirect) => redirect.kind === 'read');
  if (command.input) expandText(command.input, walk, deeper(place));
  else if (read) runScript(read.target, 'shell', walk, place);
  else if (command.pipedFrom) pipedIntoShell(command.pipedFrom, walk, place);
}

function pipedIntoShell(source: ShellCommand, walk: Walk, place: Place): void {
  const program = programName(source.words[0] ?? '');
  const args = source.words.slice(1);
  if (program === 'echo' || program === 'printf') {
    const text = args.filter((arg) => !/^-[neE]+$/.test(arg)).join(' ').replace(/\\n/g, '\n');
    return expandText(text, walk, deeper(place));
  }
  if (program === 'cat' && source.input) return expandText(source.input, walk, deeper(place));
  if (program === 'cat' && args.length > 0) return args.filter((arg) => !arg.startsWith('-')).forEach((file) => runScript(file, 'shell', walk, place));
  note(walk, `pipes the output of ${program || 'a command'} into a shell`);
}

/** Whether a file run by path is a shell script: no `#!` line, or one naming a shell (directly or through env). */
function runsAsShell(text: string): boolean {
  if (!text.startsWith('#!')) return true;
  const [interpreter = '', ...args] = text.slice(2, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n')).trim().split(/\s+/);
  const name = programName(interpreter) === 'env' ? args.find((arg) => !arg.startsWith('-')) ?? '' : interpreter;
  return SHELLS.includes(programName(name));
}

/** Reads and follows a script run through a shell (`bash x.sh`, `source x`) or by its path (`./x.sh`). */
function runScript(path: string, how: 'shell' | 'path', walk: Walk, place: Place): void {
  if (!walk.readsFiles || path.startsWith('/dev/')) return;
  if (path.includes(UNKNOWN)) return note(walk, 'runs a script whose path is only known when it runs');
  const full = resolveDirectory(place.cwd, expandTilde(path, walk.env.HOME));
  if (full === null) return note(walk, `runs ${path} from a directory that is only known when it runs`);
  const file = walk.files.read(full);
  if (file.kind === 'unreadable') return note(walk, `script ${path} ${file.reason}`);
  if (file.kind === 'binary' && how === 'shell') return note(walk, `script ${path} is not a text file`);
  if (file.kind !== 'text' || (how === 'path' && !runsAsShell(file.text))) return;
  expandText(file.text, walk, deeper(place));
}

function evaluate(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  expandText(words.slice(1).join(' '), walk, deeper(place));
}

function source(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  if (words[1] !== undefined) runScript(words[1], 'shell', walk, place);
}

function find(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  for (let index = 1; index < words.length; index += 1) {
    if (!FIND_EXEC.has(words[index]!)) continue;
    const end = words.findIndex((word, at) => at > index && (word === ';' || word === '+'));
    const inner = words.slice(index + 1, end < 0 ? words.length : end);
    expandCommand(inner, emptyCommand(inner), walk, place);
    index = end < 0 ? words.length : end;
  }
}

function git(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  const expansion = expandGit(words.slice(1), {
    cwd: walk.readsFiles ? place.cwd : undefined,
    sessionAliases: walk.gitAliases,
    aliasFromConfig: (name, cwd) => gitAliasFromConfig(walk.files, cwd, walk.env, name),
  });
  for (const normalised of expansion.commands) emit(walk, normalised);
  for (const inner of expansion.commandWords) expandCommand(inner, emptyCommand(inner), walk, place);
  for (const text of expansion.shellTexts) expandText(text, walk, deeper(place));
  for (const name of expansion.unresolved) note(walk, `git ${name} may be an alias in a repository only known when it runs`);
}

function packageRunner(words: string[], command: ShellCommand, walk: Walk, place: Place): void {
  const unwrapped = unwrap(words, PACKAGE_RUNNER_SPEC);
  for (const text of unwrapped.texts) expandText(text, walk, deeper(place));
  if (unwrapped.command.length > 0) expandCommand(unwrapped.command, command, walk, place);
}

/** The toolkit's `context run … -- <command>`: one argument is a command line, several are one command. */
function toolkit(words: string[], _command: ShellCommand, walk: Walk, place: Place): void {
  const context = words.indexOf('context', 1);
  const separator = words.indexOf('--', 1);
  if (context < 0 || words[context + 1] !== 'run' || separator < context) return;
  const inner = words.slice(separator + 1);
  if (inner.length === 1) expandText(inner[0]!, walk, deeper(place));
  else if (inner.length > 1) expandCommand(inner, emptyCommand(inner), walk, place);
}

function node(words: string[], command: ShellCommand, walk: Walk, place: Place): void {
  if (TOOLKIT_BIN.test(programName(words[1] ?? ''))) toolkit(words.slice(1), command, walk, place);
}

function packageManager(words: string[], command: ShellCommand, walk: Walk, place: Place): void {
  const run = packageRun(programName(words[0]!), words, place.cwd, walk.readsFiles ? walk.files : null);
  if (run.kind === 'runner') packageRunner(run.words, command, walk, place);
  else if (run.kind === 'unchecked') note(walk, run.reason);
  else if (run.kind === 'scripts') for (const text of run.texts) expandText(text, walk, { cwd: run.dir, depth: place.depth + 1 });
}

const HANDLERS = new Map<string, Handler>([
  ...Object.keys(WRAPPERS).map((name): [string, Handler] => [name, wrapper]),
  ...SHELLS.map((name): [string, Handler] => [name, shell]),
  ['xargs', xargs],
  ['cd', changeDirectory],
  ['pushd', changeDirectory],
  ['popd', changeDirectory],
  ['eval', evaluate],
  ['source', source],
  ['.', source],
  ['find', find],
  ['git', git],
  ['npm', packageManager],
  ['pnpm', packageManager],
  ['yarn', packageManager],
  ['bun', packageManager],
  ['create-syntra', toolkit],
  ['node', node],
]);

/** Follows a command line through shells, wrappers, scripts and git aliases (see {@link CommandAnalysis}). */
export function expandCommandLine(command: string, context: AnalysisContext = {}): CommandAnalysis {
  const walk: Walk = {
    out: { segments: [], texts: [], unchecked: [] },
    files: new FileCache(),
    env: context.env ?? process.env,
    readsFiles: context.cwd !== undefined,
    gitAliases: new Map(),
    count: 0,
  };
  try {
    expandText(command, walk, { cwd: context.cwd ?? null, depth: 0 });
  } catch {
    note(walk, 'could not be parsed');
  }
  return walk.out;
}
