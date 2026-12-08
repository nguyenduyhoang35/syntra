import { FileCache, packageScripts, resolveDirectory } from './command-files';
import { UNKNOWN } from './shell-text';

/** What a package manager command runs. */
export type PackageRun =
  | { kind: 'scripts'; dir: string; texts: string[] }
  | { kind: 'runner'; words: string[] }
  | { kind: 'unchecked'; reason: string }
  | { kind: 'none' };

const DIRECTORY_OPTIONS = new Set(['--prefix', '-C', '--dir', '--cwd']);
const WORKSPACE_OPTIONS = new Set(['-w', '--workspace', '--filter', '-F', '--workspaces', '-ws', '-r', '--recursive']);
const VALUE_OPTIONS = new Set([...DIRECTORY_OPTIONS, '-w', '--workspace', '--filter', '-F']);
const RUN_COMMANDS = new Set(['run', 'run-script', 'rum', 'urn']);
const NPM_LIFECYCLE = new Map([['test', 'test'], ['t', 'test'], ['tst', 'test'], ['start', 'start'], ['stop', 'stop'], ['restart', 'restart']]);
const EXEC_COMMANDS = new Map([['npm', ['exec', 'x']], ['pnpm', ['exec', 'dlx']], ['yarn', ['exec', 'dlx']], ['bun', ['x', 'exec']]]);

interface ManagerArguments {
  rest: string[];
  cwd: string | null;
  workspace: boolean;
}

/** Removes the package manager's own options in front of its subcommand; `--prefix dir` moves the package root. */
function readManagerOptions(args: readonly string[], cwd: string | null): ManagerArguments {
  let index = 0;
  let dir = cwd;
  while (args[index]?.startsWith('-')) {
    const word = args[index]!;
    const at = word.startsWith('--') ? word.indexOf('=') : -1;
    const name = at < 0 ? word : word.slice(0, at);
    const takesValue = VALUE_OPTIONS.has(name) && at < 0;
    const value = takesValue ? args[index + 1] ?? '' : word.slice(at + 1);
    if (DIRECTORY_OPTIONS.has(name)) dir = resolveDirectory(dir, value);
    index += takesValue ? 2 : 1;
  }
  const rest = args.slice(index);
  const options = [...args.slice(0, index), ...rest.slice(0, rest.indexOf('--') < 0 ? undefined : rest.indexOf('--'))];
  const workspace = options.some((option) => WORKSPACE_OPTIONS.has(option.split('=')[0]!));
  return { rest, cwd: dir, workspace };
}

function scriptName(manager: string, rest: readonly string[]): string | undefined {
  const [sub = '', ...more] = rest;
  if (RUN_COMMANDS.has(sub)) return more.find((word) => !word.startsWith('-'));
  if (manager === 'npm') return NPM_LIFECYCLE.get(sub);
  if (manager === 'bun') return undefined;
  return sub === 'test' || sub === 'start' ? sub : undefined;
}

const unchecked = (reason: string): PackageRun => ({ kind: 'unchecked', reason });

/**
 * Scripts that `npm|pnpm|yarn|bun run <name>` (and `npm test`, `npm start` …) run, with their
 * `pre`/`post` scripts, from the nearest package.json; or the package binary `npm exec`, `pnpm dlx` …
 * run. Without `readsFiles` no package.json is read and scripts are not followed.
 */
export function packageRun(manager: string, words: readonly string[], cwd: string | null, files: FileCache | null): PackageRun {
  const args = readManagerOptions(words.slice(1), cwd);
  if (EXEC_COMMANDS.get(manager)?.includes(args.rest[0] ?? '')) return { kind: 'runner', words: args.rest };
  const name = scriptName(manager, args.rest);
  if (name === undefined || files === null) return { kind: 'none' };
  if (name.includes(UNKNOWN)) return unchecked('runs a package script whose name is only known when it runs');
  if (args.workspace) return unchecked(`${manager} runs workspace package scripts, which are not followed`);
  if (args.cwd === null) return unchecked(`runs package script ${name} from a directory that is only known when it runs`);
  const found = packageScripts(files, args.cwd);
  if (found.kind === 'unreadable') return unchecked(found.reason);
  if (found.kind === 'none') return { kind: 'none' };
  const texts = [`pre${name}`, name, `post${name}`].filter((key) => Object.hasOwn(found.scripts, key)).map((key) => found.scripts[key]!);
  return { kind: 'scripts', dir: found.dir, texts };
}
