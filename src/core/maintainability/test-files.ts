import type * as TS from 'typescript';
import type { TypeScriptApi } from './measure';

/** What a test file runs and asserts, and the places where a test was switched off or made vacuous. */
export interface TestFileMeasurement {
  /** Test cases that run: `it(…)`, `test(…)`, their `.each` forms; not skipped, to-do or excluded ones. */
  cases: number;
  /** Calls to `expect(…)`, `assert…(…)` and helpers whose names start with `expect` or `assert`. */
  assertions: number;
  weakened: Array<{ line: number; how: WeakeningKind }>;
}

export type WeakeningKind = 'skip' | 'only' | 'todo' | 'always-skipped' | 'constant-assertion' | 'self-comparison';

const CASE_NAMES = new Set(['it', 'test']);
const BLOCK_NAMES = new Set(['it', 'test', 'describe', 'suite']);
const EXCLUDED_ALIASES: Record<string, WeakeningKind> = { xit: 'skip', xtest: 'skip', xdescribe: 'skip', fit: 'only', fdescribe: 'only' };
const ASSERTION_CALL = /^(expect|assert)/;
const EQUALITY_MATCHERS = new Set(['toBe', 'toEqual', 'toStrictEqual']);

interface CalleeChain {
  root: string;
  members: string[];
}

/** `it.skip.each` → { root: 'it', members: ['skip', 'each'] }, looking through `it.each([...])(…)`. */
function calleeChain(ts: TypeScriptApi, expression: TS.Expression): CalleeChain | null {
  const members: string[] = [];
  let current: TS.Expression = expression;
  for (;;) {
    if (ts.isPropertyAccessExpression(current)) {
      members.unshift(current.name.text);
      current = current.expression;
    } else if (ts.isCallExpression(current)) current = current.expression;
    else if (ts.isIdentifier(current)) return { root: current.text, members };
    else return null;
  }
}

const isLiteral = (ts: TypeScriptApi, node: TS.Node | undefined): boolean =>
  node !== undefined &&
  (ts.isLiteralExpression(node) || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === 'undefined'));

/** `it.skipIf(true)` and `it.runIf(false)`: a condition written so the test never runs. */
function alwaysSkipped(ts: TypeScriptApi, call: TS.CallExpression): boolean {
  const callee = call.expression;
  if (!ts.isCallExpression(callee) || !ts.isPropertyAccessExpression(callee.expression)) return false;
  const condition = callee.arguments[0];
  const method = callee.expression.name.text;
  return (method === 'skipIf' && condition?.kind === ts.SyntaxKind.TrueKeyword) || (method === 'runIf' && condition?.kind === ts.SyntaxKind.FalseKeyword);
}

/** `a`, `a.b.c`: a plain reference whose two readings in one assertion are the same value. Calls are not, since they may differ. */
function referenceText(ts: TypeScriptApi, node: TS.Expression): string | null {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isParenthesizedExpression(node)) return referenceText(ts, node.expression);
  if (!ts.isPropertyAccessExpression(node)) return null;
  const base = referenceText(ts, node.expression);
  return base === null ? null : `${base}.${node.name.text}`;
}

/** `expect(x).toBe(x)`: an equality assertion whose expected value is the actual one, so it cannot fail. */
function comparesWithItself(ts: TypeScriptApi, call: TS.CallExpression, chain: CalleeChain): boolean {
  if (chain.root !== 'expect' || chain.members.length !== 1 || !EQUALITY_MATCHERS.has(chain.members[0]!)) return false;
  const matcher = call.expression;
  if (!ts.isPropertyAccessExpression(matcher) || !ts.isCallExpression(matcher.expression)) return false;
  const [actual] = matcher.expression.arguments;
  const [expected] = call.arguments;
  if (!actual || !expected) return false;
  const text = referenceText(ts, actual);
  return text !== null && text === referenceText(ts, expected);
}

function weakeningOf(ts: TypeScriptApi, call: TS.CallExpression, chain: CalleeChain): WeakeningKind | null {
  if (EXCLUDED_ALIASES[chain.root]) return EXCLUDED_ALIASES[chain.root]!;
  if (BLOCK_NAMES.has(chain.root)) {
    if (chain.members.includes('only')) return 'only';
    if (chain.members.includes('skip')) return 'skip';
    if (chain.members.includes('todo')) return 'todo';
    if (alwaysSkipped(ts, call)) return 'always-skipped';
  }
  if (chain.root === 'expect' && chain.members.length === 0 && isLiteral(ts, call.arguments[0])) return 'constant-assertion';
  if (comparesWithItself(ts, call, chain)) return 'self-comparison';
  return null;
}

/** True for the inner call of a curried form such as `it.each([...])` in `it.each([...])('name', fn)`. */
const isCalleeOfCall = (ts: TypeScriptApi, node: TS.CallExpression): boolean => ts.isCallExpression(node.parent) && node.parent.expression === node;

function isAssertion(ts: TypeScriptApi, call: TS.CallExpression, chain: CalleeChain): boolean {
  if (ts.isIdentifier(call.expression)) return ASSERTION_CALL.test(call.expression.text);
  return chain.root === 'assert' && ts.isPropertyAccessExpression(call.expression);
}

/** Counts the cases and assertions of one test file and the places where a test was weakened. */
export function measureTestFile(ts: TypeScriptApi, source: TS.SourceFile): TestFileMeasurement {
  const measurement: TestFileMeasurement = { cases: 0, assertions: 0, weakened: [] };
  const record = (call: TS.CallExpression) => {
    const chain = calleeChain(ts, call.expression);
    if (!chain) return;
    if (isAssertion(ts, call, chain)) measurement.assertions += 1;
    if (isCalleeOfCall(ts, call)) return;
    const how = weakeningOf(ts, call, chain);
    if (how) measurement.weakened.push({ line: source.getLineAndCharacterOfPosition(call.getStart(source)).line + 1, how });
    const switchedOff = how === 'skip' || how === 'todo' || how === 'always-skipped';
    if (CASE_NAMES.has(chain.root) && !switchedOff) measurement.cases += 1;
  };
  const visit = (node: TS.Node): void => {
    if (ts.isCallExpression(node)) record(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return measurement;
}
