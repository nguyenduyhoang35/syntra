/** Options of a command that runs another command given as its remaining arguments. */
export interface WrapperSpec {
  /** Options that take a value, short and long spellings. */
  values?: readonly string[];
  /** Options whose value is a shell command line the wrapper runs. */
  texts?: readonly string[];
  /** Options whose value is the directory the command runs in. */
  directories?: readonly string[];
  /** Plain arguments before the command (the duration of `timeout`, the lock file of `flock`). */
  positionals?: number;
  /** Whether `NAME=value` arguments may precede the command. */
  assignments?: boolean;
}

export interface Unwrapped {
  /** The wrapped command's words; empty when there is none. */
  command: string[];
  /** Shell command lines given through a text option (`env -S`, `flock -c`, `npx -c`). */
  texts: string[];
  /** Value of a directory option (`env -C`, `sudo -D`), if any. */
  directory?: string;
}

const TIMEOUT: WrapperSpec = { values: ['-s', '--signal', '-k', '--kill-after'], positionals: 1 };
const PACKAGE_RUNNER: WrapperSpec = { values: ['-p', '--package'], texts: ['-c', '--call'] };

export const WRAPPERS: Readonly<Record<string, WrapperSpec>> = {
  sudo: {
    values: ['-u', '--user', '-g', '--group', '-C', '--close-from', '-D', '--chdir', '-h', '--host', '-p', '--prompt', '-r', '--role',
      '-t', '--type', '-T', '--command-timeout', '-U', '--other-user'],
    directories: ['-D', '--chdir'],
  },
  doas: { values: ['-u', '-C'] },
  env: { values: ['-u', '--unset', '-C', '--chdir'], texts: ['-S', '--split-string'], directories: ['-C', '--chdir'], assignments: true },
  nohup: {},
  setsid: {},
  chronic: {},
  unbuffer: {},
  winpty: {},
  builtin: {},
  command: {},
  time: { values: ['-f', '--format', '-o', '--output'] },
  timeout: TIMEOUT,
  gtimeout: TIMEOUT,
  nice: { values: ['-n', '--adjustment'] },
  ionice: { values: ['-c', '--class', '-n', '--classdata', '-p', '--pid', '-P', '--pgid', '-u', '--uid'] },
  stdbuf: { values: ['-i', '--input', '-o', '--output', '-e', '--error'] },
  exec: { values: ['-a'] },
  flock: { values: ['-w', '--wait', '--timeout', '-E', '--conflict-exit-code'], texts: ['-c', '--command'], positionals: 1 },
  watch: { values: ['-n', '--interval', '-q', '--equexit'] },
  caffeinate: { values: ['-t', '-w'] },
  xargs: {
    values: ['-I', '-J', '-L', '-n', '--max-args', '-P', '--max-procs', '-s', '--max-chars', '-d', '--delimiter', '-E', '--eof', '-a',
      '--arg-file', '--process-slot-var', '-R', '-S'],
  },
  npx: PACKAGE_RUNNER,
  pnpx: PACKAGE_RUNNER,
  bunx: PACKAGE_RUNNER,
  'cross-env': { assignments: true },
  'cross-env-shell': { assignments: true },
};

/** `pnpm exec`, `npm exec`, `yarn dlx` … take the same options as `npx`. */
export const PACKAGE_RUNNER_SPEC = PACKAGE_RUNNER;

function takesValue(spec: WrapperSpec, option: string): boolean {
  return Boolean(spec.values?.includes(option) || spec.texts?.includes(option));
}

/** Option name and attached value of `--name=value`, `-xVALUE` or a short cluster ending in a value option. */
function optionParts(word: string, spec: WrapperSpec): [name: string, inline: string | undefined] {
  if (word.startsWith('--')) {
    const at = word.indexOf('=');
    return at < 0 ? [word, undefined] : [word.slice(0, at), word.slice(at + 1)];
  }
  for (let index = 1; index < word.length; index += 1) {
    const option = `-${word[index]}`;
    if (takesValue(spec, option)) return [option, index + 1 < word.length ? word.slice(index + 1) : undefined];
  }
  return [word, undefined];
}

/** Number of words the option at `index` uses; records text and directory values. */
function readOption(words: readonly string[], index: number, spec: WrapperSpec, result: Unwrapped): number {
  const [name, inline] = optionParts(words[index]!, spec);
  if (!takesValue(spec, name)) return 1;
  const value = inline ?? words[index + 1] ?? '';
  if (spec.texts?.includes(name)) result.texts.push(value);
  if (spec.directories?.includes(name)) result.directory = value;
  return inline === undefined ? 2 : 1;
}

/** The command a wrapper runs: its options, assignments and leading plain arguments removed. */
export function unwrap(words: readonly string[], spec: WrapperSpec): Unwrapped {
  const result: Unwrapped = { command: [], texts: [] };
  let positionals = spec.positionals ?? 0;
  let index = 1;
  while (index < words.length) {
    const word = words[index]!;
    if (word === '--') {
      index += 1;
      break;
    }
    if (spec.assignments && /^\w+=/.test(word)) index += 1;
    else if (word.startsWith('-') && word.length > 1) index += readOption(words, index, spec, result);
    else if (positionals > 0) {
      positionals -= 1;
      index += 1;
    } else break;
  }
  result.command = words.slice(index);
  return result;
}

/** The text `xargs -I X` (or `-i`, `--replace`, `-J X`) replaces with each input item, if any. */
export function xargsReplacement(words: readonly string[]): string | undefined {
  for (let index = 1; index < words.length; index += 1) {
    const word = words[index]!;
    if (word === '-I' || word === '-J') return words[index + 1];
    const attached = /^(?:-I|-J|-i|--replace=)(.+)$/.exec(word);
    if (attached) return attached[1];
    if (word === '-i' || word === '--replace') return '{}';
    if (!word.startsWith('-')) return undefined;
    if (WRAPPERS.xargs?.values?.includes(word)) index += 1;
  }
  return undefined;
}
