import type { TestResults } from './test-results';

/**
 * Runs only the test classes a change adds or modifies, for JVM build tools: a large suite then
 * runs in seconds instead of minutes, twice per regression proof (base and working tree).
 */

/** gates.json `select` values: the whole suite (default) or the changed test classes. */
export const TEST_SELECTIONS = ['all', 'changed-tests'] as const;
export type TestSelection = (typeof TEST_SELECTIONS)[number];

export type JvmTool = 'maven' | 'gradle';

/** A source file in a JVM test folder (`src/test/java`, `src/integrationTest/kotlin`, …). */
const JVM_TEST_SOURCE = /(?:^|\/)src\/[^/]*[tT]est[^/]*\/(?:java|kotlin|groovy|scala)\/(?:.+\/)?([^/]+)\.(?:java|kt|groovy|scala)$/;
/** Class names the test runners pick up by default (Surefire, Failsafe, Gradle with JUnit or Spock). */
const TEST_CLASS_NAME = /^Test|(?:Test|Tests|TestCase|IT|ITCase|Spec)$/;
/** The only names that reach the command line: no quoting, globbing or substitution is possible. */
const SAFE_CLASS_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Anything that would let the command do more than run one program. */
const SHELL_SYNTAX = /[;&|<>`$()\n\r]/;

const TOOLS: Array<[RegExp, JvmTool]> = [
  [/^(?:.*[\\/])?mvnw?(?:\.cmd)?$/, 'maven'],
  [/^(?:.*[\\/])?gradlew?(?:\.bat)?$/, 'gradle'],
];

/** The JVM build tool a single-program command runs, or null (chained commands, other tools). */
export function jvmTool(command: string): JvmTool | null {
  if (SHELL_SYNTAX.test(command)) return null;
  const program = command.trim().split(/\s+/)[0] ?? '';
  return TOOLS.find(([pattern]) => pattern.test(program))?.[1] ?? null;
}

export interface ChangedTestClasses {
  /** Simple class names, each once. */
  classes: string[];
  /** The changed files those classes come from. */
  files: string[];
  /** Test files whose name is not a plain class name: never put on a command line. */
  unsafe: string[];
}

export function changedTestClasses(paths: string[]): ChangedTestClasses {
  const found: ChangedTestClasses = { classes: [], files: [], unsafe: [] };
  for (const path of paths) {
    const name = JVM_TEST_SOURCE.exec(path)?.[1];
    if (!name || !TEST_CLASS_NAME.test(name)) continue;
    if (!SAFE_CLASS_NAME.test(name)) {
      found.unsafe.push(path);
      continue;
    }
    found.files.push(path);
    if (!found.classes.includes(name)) found.classes.push(name);
  }
  return found;
}

/** The command with the class selection added in the tool's own syntax. */
export function withTestClasses(command: string, tool: JvmTool, classes: string[]): string {
  if (tool === 'maven') return `${command} -Dtest=${classes.join(',')} -Dsurefire.failIfNoSpecifiedTests=false -DfailIfNoTests=false`;
  return `${command} ${classes.map((name) => `--tests ${name}`).join(' ')}`;
}

/** The class a test id belongs to: `pkg.Outer$Inner::name` → `Outer`. */
const classOf = (id: string): string => (id.split('::')[0] ?? '').split(/[./\\]/).pop()!.split('$')[0]!;

/** Only the results of the selected classes: reports an earlier run left behind are not read as this run's. */
export function ofClasses(results: TestResults, classes: string[]): TestResults {
  return { format: results.format, tests: Object.fromEntries(Object.entries(results.tests).filter(([id]) => classes.includes(classOf(id)))) };
}

export type ChangedTestsPlan = { tool: JvmTool; classes: string[]; files: string[]; command: string } | { reason: string };

/** What `select: "changed-tests"` runs for these changed files, or why it cannot run anything. */
export function planChangedTests(command: string, changed: string[]): ChangedTestsPlan {
  const tool = jvmTool(command);
  if (!tool) return { reason: `select "changed-tests" needs a single Maven or Gradle command (mvn, mvnw, gradle, gradlew) without shell operators; got "${command}"` };
  const { classes, files, unsafe } = changedTestClasses(changed);
  if (unsafe.length) return { reason: `changed test files whose names are not plain class names were not run: ${unsafe.join(', ')}` };
  if (!classes.length) return { reason: 'no JVM test class changed since the base, so select "changed-tests" has nothing to run: add a test that fails without the fix, or remove "select" to run the whole suite' };
  return { tool, classes, files, command: withTestClasses(command, tool, classes) };
}
