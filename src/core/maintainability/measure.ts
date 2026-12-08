import type * as TS from 'typescript';
import { exportUse, type ExportUse } from './exports';
import type { Finding, Thresholds } from './model';
import { measureTestFile } from './test-files';

/** The TypeScript compiler API, loaded from the project that is measured (it is not a dependency of Syntra). */
export type TypeScriptApi = typeof TS;

export interface FunctionRecord {
  file: string;
  symbol: string;
  line: number;
  lines: number;
  /** The body without comments and whitespace, for exact-duplicate detection. */
  normalizedBody: string;
}

export interface FileMeasurement {
  findings: Finding[];
  functions: FunctionRecord[];
  /** Relative module specifiers of runtime imports and re-exports (type-only imports are left out). */
  relativeImports: string[];
  exports: ExportUse;
}

const GENERIC_SYMBOL_NAMES = new Set(['process', 'handle', 'helper', 'manager', 'data', 'result', 'response', 'item', 'value', 'obj', 'temp', 'tmp', 'stuff', 'doStuff', 'foo', 'bar']);
const UPPER_CASE_MARKER = /\b(TODO|FIXME|HACK|XXX)\b/;
const LABEL_MARKER = /\b(todo|fixme|hack|xxx)\s*[:(]/i;
/** An issue number, a URL, or a tracker id such as KI-10, TD-03 or JIRA-123. */
const TODO_REFERENCE = /#\d+|https?:\/\/|\b([A-Z][A-Z0-9]*)-\d+\b/g;
/** Standard names written like tracker ids (UTF-8, ISO-8601, RFC-9110 …): not a reference to tracked work. */
const NOT_A_TRACKER = new Set(['UTF', 'ISO', 'RFC', 'ES', 'ECMA', 'SHA', 'MD', 'TLS', 'SSL', 'HTTP', 'IEEE', 'WCAG', 'X', 'ASCII', 'UCS', 'CP', 'BASE', 'AES', 'RSA', 'TCP', 'UDP', 'IPV', 'H', 'P']);
const LINT_DISABLE = /\beslint-disable(?:-next-line|-line)?\b/;
const COVERAGE_IGNORE = /\b(?:istanbul|c8|v8)\s+ignore\b/;
const TS_IGNORE = /@ts-(?:ignore|nocheck)\b/;
const TS_EXPECT_ERROR = /@ts-expect-error\b(.*)/;
/** A comment that says something: at least one word of three letters. */
const EXPLAINS = /[A-Za-z]{3,}/;

function hasTrackerReference(text: string): boolean {
  for (const match of text.matchAll(TODO_REFERENCE)) {
    if (!match[1] || !NOT_A_TRACKER.has(match[1])) return true;
  }
  return false;
}

/** A marker counts in upper case anywhere, and in any case when followed by a colon or parenthesis, so prose such as "a to-do list" does not. */
const isWorkMarker = (text: string): boolean => UPPER_CASE_MARKER.test(text) || LABEL_MARKER.test(text);

/** Lint, coverage or type suppressions that give no reason. */
function isUnexplainedSuppression(text: string): boolean {
  const expectError = TS_EXPECT_ERROR.exec(text);
  const withoutReason = (LINT_DISABLE.test(text) || COVERAGE_IGNORE.test(text)) && !/\s--\s*\S/.test(text);
  const unexplainedExpect = expectError !== null && !/[A-Za-z]/.test(expectError[1]!.replace(/\*\/$/, ''));
  return withoutReason || TS_IGNORE.test(text) || unexplainedExpect;
}

function scriptKind(ts: TypeScriptApi, path: string): TS.ScriptKind {
  if (path.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (path.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/.test(path)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export interface MeasuredSource {
  /** Project-relative path with forward slashes. */
  path: string;
  text: string;
  /** A test file: also checked for skipped, focused, to-do and vacuous tests (`weakened-test`). */
  isTest?: boolean;
}

export const parseSource = (ts: TypeScriptApi, file: Pick<MeasuredSource, 'path' | 'text'>): TS.SourceFile => ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true, scriptKind(ts, file.path));

/** Measures one source file. */
export function measureFile(ts: TypeScriptApi, file: MeasuredSource, limits: Thresholds): FileMeasurement {
  const source = parseSource(ts, file);
  const measurer = new FileMeasurer(ts, source, file.path, limits);
  measurer.measure();
  if (file.isTest) measurer.findings.push(...weakenedTestFindings(ts, source, file.path));
  return { findings: measurer.findings, functions: measurer.functions, relativeImports: relativeImports(ts, source), exports: exportUse(ts, source) };
}

function weakenedTestFindings(ts: TypeScriptApi, source: TS.SourceFile, path: string): Finding[] {
  const { weakened } = measureTestFile(ts, source);
  if (!weakened.length) return [];
  const places = weakened.map(({ line, how }) => `${how} at line ${line}`).join(', ');
  return [{ rule: 'weakened-test', file: path, symbol: '(file)', line: weakened[0]!.line, value: weakened.length, limit: 0, message: `${weakened.length} test(s) switched off or made vacuous (${places}); run them or delete them on purpose` }];
}

type FunctionNode = TS.FunctionLikeDeclaration;

/** Walks one file: per-function metrics, per-symbol counts of `any` and swallowed errors, and comment markers. */
class FileMeasurer {
  readonly findings: Finding[] = [];
  readonly functions: FunctionRecord[] = [];
  private readonly counts = new Map<string, { rule: 'explicit-any' | 'swallowed-error'; symbol: string; line: number; count: number }>();
  private readonly anonymousIndex = new Map<string, number>();
  private readonly symbolUses = new Map<string, number>();

  constructor(
    private readonly ts: TypeScriptApi,
    private readonly source: TS.SourceFile,
    private readonly path: string,
    private readonly limits: Thresholds,
  ) {}

  measure(): void {
    this.visit(this.source, '');
    this.reportCounts();
    this.measureFileLength();
    this.measureComments();
  }

  private lineOf(position: number): number {
    return this.source.getLineAndCharacterOfPosition(position).line + 1;
  }

  private visit(node: TS.Node, scope: string): void {
    const ts = this.ts;
    if (ts.isFunctionLike(node) && 'body' in node && node.body) {
      const symbol = this.symbolOf(node, scope);
      this.measureFunction(node, symbol);
      ts.forEachChild(node, (child) => this.visit(child, symbol));
      return;
    }
    if (ts.isClassLike(node) && node.name) {
      ts.forEachChild(node, (child) => this.visit(child, scope ? `${scope}.${node.name!.text}` : node.name!.text));
      return;
    }
    if (node.kind === ts.SyntaxKind.AnyKeyword) this.count('explicit-any', scope, node);
    if ((ts.isCatchClause(node) && this.isSwallowed(node.block)) || this.isSwallowingPromiseCatch(node)) this.count('swallowed-error', scope, node);
    ts.forEachChild(node, (child) => this.visit(child, scope));
  }

  /** A function's path; a name used twice in one scope gets `#2`, `#3` so each keeps its own accepted value. */
  private symbolOf(node: FunctionNode, scope: string): string {
    const name = this.nameOf(node);
    if (name) {
      const symbol = scope ? `${scope}.${name}` : name;
      const uses = (this.symbolUses.get(symbol) ?? 0) + 1;
      this.symbolUses.set(symbol, uses);
      return uses === 1 ? symbol : `${symbol}#${uses}`;
    }
    const next = (this.anonymousIndex.get(scope) ?? 0) + 1;
    this.anonymousIndex.set(scope, next);
    const anonymous = `(anonymous ${next})`;
    return scope ? `${scope}.${anonymous}` : anonymous;
  }

  private nameOf(node: FunctionNode): string | null {
    const ts = this.ts;
    if (ts.isConstructorDeclaration(node)) return 'constructor';
    if (node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) || ts.isPrivateIdentifier(node.name))) return node.name.text;
    const parent = node.parent;
    if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
    if ((ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) && ts.isIdentifier(parent.name)) return parent.name.text;
    return null;
  }

  private measureFunction(node: FunctionNode, symbol: string): void {
    const line = this.lineOf(node.getStart(this.source));
    const lines = this.lineOf(node.getEnd()) - line + 1;
    const complexity = 1 + this.decisionPoints(node.body!);
    const depth = this.maxNesting(node.body!, 0);
    const parameters = node.parameters.filter((parameter) => !(this.ts.isIdentifier(parameter.name) && parameter.name.text === 'this')).length;
    const base = { file: this.path, symbol, line };
    if (lines > this.limits.functionLines) this.findings.push({ ...base, rule: 'function-length', value: lines, limit: this.limits.functionLines, message: `${lines} lines (limit ${this.limits.functionLines})` });
    if (complexity > this.limits.cyclomaticComplexity) this.findings.push({ ...base, rule: 'cyclomatic-complexity', value: complexity, limit: this.limits.cyclomaticComplexity, message: `cyclomatic complexity ${complexity} (limit ${this.limits.cyclomaticComplexity})` });
    if (depth > this.limits.nestingDepth) this.findings.push({ ...base, rule: 'nesting-depth', value: depth, limit: this.limits.nestingDepth, message: `nesting depth ${depth} (limit ${this.limits.nestingDepth})` });
    if (parameters > this.limits.parameters) this.findings.push({ ...base, rule: 'parameter-count', value: parameters, limit: this.limits.parameters, message: `${parameters} parameters (limit ${this.limits.parameters}); pass an object` });
    const name = symbol.split('.').pop() ?? symbol;
    if (GENERIC_SYMBOL_NAMES.has(name)) this.findings.push({ ...base, rule: 'generic-name', value: 1, limit: 0, message: `function name "${name}" does not say what it does` });
    this.functions.push({ ...base, lines, normalizedBody: this.normalized(node.body!) });
  }

  /** Branches of the function's own body; nested functions are measured on their own. */
  private decisionPoints(node: TS.Node): number {
    const ts = this.ts;
    const branching = new Set([
      ts.SyntaxKind.IfStatement,
      ts.SyntaxKind.ConditionalExpression,
      ts.SyntaxKind.CaseClause,
      ts.SyntaxKind.ForStatement,
      ts.SyntaxKind.ForInStatement,
      ts.SyntaxKind.ForOfStatement,
      ts.SyntaxKind.WhileStatement,
      ts.SyntaxKind.DoStatement,
      ts.SyntaxKind.CatchClause,
    ]);
    const shortCircuit = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken]);
    const isDecision = (current: TS.Node) => branching.has(current.kind) || (ts.isBinaryExpression(current) && shortCircuit.has(current.operatorToken.kind));
    let count = 0;
    const walk = (current: TS.Node): void => {
      if (current !== node && ts.isFunctionLike(current)) return;
      if (isDecision(current)) count += 1;
      ts.forEachChild(current, walk);
    };
    walk(node);
    return count;
  }

  /** Deepest nesting of control blocks; an `else if` stays at the depth of its `if`. */
  private maxNesting(node: TS.Node, depth: number): number {
    const ts = this.ts;
    let deepest = depth;
    ts.forEachChild(node, (child) => {
      if (ts.isFunctionLike(child)) return;
      const nests = ts.isIfStatement(child) ? !(ts.isIfStatement(node) && node.elseStatement === child) : ts.isIterationStatement(child, false) || ts.isSwitchStatement(child) || ts.isTryStatement(child);
      deepest = Math.max(deepest, this.maxNesting(child, nests ? depth + 1 : depth));
    });
    return deepest;
  }

  /** A block with no statement and no comment that explains, in words, why the error is ignored. */
  private isSwallowed(block: TS.Block): boolean {
    if (block.statements.length > 0) return false;
    const inner = this.source.text.slice(block.getStart(this.source) + 1, block.getEnd() - 1);
    return !EXPLAINS.test(inner);
  }

  /** `promise.catch(() => {})`: a rejection handler with an empty body. */
  private isSwallowingPromiseCatch(node: TS.Node): boolean {
    const ts = this.ts;
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'catch') return false;
    const handler = node.arguments[0];
    return handler !== undefined && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) && ts.isBlock(handler.body) && this.isSwallowed(handler.body);
  }

  private normalized(body: TS.Node): string {
    return body
      .getText(this.source)
      .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
      .replace(/\s+/g, '');
  }

  private count(rule: 'explicit-any' | 'swallowed-error', scope: string, node: TS.Node): void {
    const symbol = scope || '(file)';
    const key = `${rule}|${symbol}`;
    const entry = this.counts.get(key);
    if (entry) entry.count += 1;
    else this.counts.set(key, { rule, symbol, line: this.lineOf(node.getStart(this.source)), count: 1 });
  }

  private reportCounts(): void {
    for (const { rule, symbol, line, count } of this.counts.values()) {
      const message = rule === 'explicit-any' ? `${count} explicit \`any\`; type it or use \`unknown\` and narrow` : `${count} empty catch without a comment saying why the error is ignored`;
      this.findings.push({ rule, file: this.path, symbol, line, value: count, limit: 0, message });
    }
  }

  private measureFileLength(): void {
    const lines = this.source.getLineAndCharacterOfPosition(this.source.getEnd()).line + 1;
    if (lines > this.limits.fileLines) this.findings.push({ rule: 'file-length', file: this.path, symbol: '(file)', line: 1, value: lines, limit: this.limits.fileLines, message: `${lines} lines (limit ${this.limits.fileLines}); split by responsibility` });
  }

  /** Suppressions without a reason and work markers (to-do, fix-me) without a reference, counted per file. */
  private measureComments(): void {
    const suppressions: number[] = [];
    const todos: number[] = [];
    for (const { text, position } of comments(this.ts, this.source)) {
      if (isUnexplainedSuppression(text)) suppressions.push(this.lineOf(position));
      if (isWorkMarker(text) && !hasTrackerReference(text)) todos.push(this.lineOf(position));
    }
    if (suppressions.length) {
      this.findings.push({ rule: 'unexplained-suppression', file: this.path, symbol: '(file)', line: suppressions[0]!, value: suppressions.length, limit: 0, message: `${suppressions.length} lint/type suppression(s) without a reason (lines ${suppressions.join(', ')}); add \`-- why\` or a description` });
    }
    if (todos.length) {
      this.findings.push({ rule: 'untracked-todo', file: this.path, symbol: '(file)', line: todos[0]!, value: todos.length, limit: 0, message: `${todos.length} TODO/FIXME without an issue or register reference (lines ${todos.join(', ')})` });
    }
  }
}

/**
 * Every comment in the file: the comment ranges around each token of the parsed tree, so that
 * comment-like text inside strings, templates and regular expressions is not mistaken for a comment.
 */
function comments(ts: TypeScriptApi, source: TS.SourceFile): Array<{ text: string; position: number }> {
  const text = source.text;
  const found = new Map<number, string>();
  const collect = (ranges: TS.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) found.set(range.pos, text.slice(range.pos, range.end));
  };
  const walk = (node: TS.Node): void => {
    collect(ts.getLeadingCommentRanges(text, node.getFullStart()));
    collect(ts.getTrailingCommentRanges(text, node.getEnd()));
    for (const child of node.getChildren(source)) walk(child);
  };
  walk(source);
  return [...found].sort(([a], [b]) => a - b).map(([position, comment]) => ({ text: comment, position }));
}

function relativeImports(ts: TypeScriptApi, source: TS.SourceFile): string[] {
  const specifiers: string[] = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const typeOnly = clause?.isTypeOnly === true || (clause !== undefined && !clause.name && clause.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.length > 0 && clause.namedBindings.elements.every((element) => element.isTypeOnly));
      if (!typeOnly && ts.isStringLiteral(statement.moduleSpecifier)) specifiers.push(statement.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(statement) && !statement.isTypeOnly && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      specifiers.push(statement.moduleSpecifier.text);
    }
  }
  return specifiers.filter((specifier) => specifier.startsWith('.'));
}
