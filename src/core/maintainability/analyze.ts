import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { matchesAnyGlob } from '../../shared/glob';
import { unusedExportFindings, type ExportUse } from './exports';
import { measureFile, parseSource, type FunctionRecord, type TypeScriptApi } from './measure';
import { measureTestFile } from './test-files';
import type { Finding, MaintainabilityConfig, Thresholds } from './model';

export interface SourceFile {
  /** Project-relative path with forward slashes. */
  path: string;
  text: string;
}

/** Larger files are not parsed (generated or bundled code); they are still reported by length. */
export const MAX_PARSED_BYTES = 1024 * 1024;

const lineCount = (text: string) => text.split('\n').length;

/** An oversized file cannot hide: it is reported as too long without being parsed. */
function oversizedFinding(file: SourceFile): Finding {
  const lines = lineCount(file.text);
  return { rule: 'file-length', file: file.path, symbol: '(file)', line: 1, value: lines, limit: 0, message: `${lines} lines in ${file.text.length} characters, over the ${MAX_PARSED_BYTES}-byte parse limit; not measured otherwise` };
}

/** Totals over the test files: compared with the base revision, a drop means tests or assertions were removed. */
export function testTotals(ts: TypeScriptApi, files: readonly SourceFile[], config: Pick<MaintainabilityConfig, 'tests'>): { cases: number; assertions: number } {
  const totals = { cases: 0, assertions: 0 };
  for (const file of files) {
    if (!matchesAnyGlob(file.path, config.tests) || file.text.length > MAX_PARSED_BYTES) continue;
    const measured = measureTestFile(ts, parseSource(ts, file));
    totals.cases += measured.cases;
    totals.assertions += measured.assertions;
  }
  return totals;
}

/** The paths the `files` globs match, split into those measured and the count an `exclude` glob removes. */
export function partitionSources(paths: readonly string[], config: Pick<MaintainabilityConfig, 'files' | 'exclude'>): { measured: string[]; excluded: number } {
  const candidates = paths.filter((path) => matchesAnyGlob(path, config.files));
  const measured = candidates.filter((path) => !matchesAnyGlob(path, config.exclude));
  return { measured, excluded: candidates.length - measured.length };
}

/** Thresholds for one file: the defaults, then every override whose globs match, in order. */
export function thresholdsFor(path: string, config: Pick<MaintainabilityConfig, 'thresholds' | 'overrides'>): Thresholds {
  return config.overrides.reduce<Thresholds>((limits, override) => (matchesAnyGlob(path, override.files) ? { ...limits, ...override.thresholds } : limits), config.thresholds);
}

/** Every maintainability finding of the given files, sorted by file, rule and symbol. */
export function analyzeSources(ts: TypeScriptApi, files: readonly SourceFile[], config: MaintainabilityConfig): Finding[] {
  const paths = new Set(files.map((file) => file.path));
  const findings: Finding[] = [];
  const functions: FunctionRecord[] = [];
  const edges = new Map<string, string[]>();
  const exports = new Map<string, ExportUse>();
  for (const file of files) {
    if (file.text.length > MAX_PARSED_BYTES) {
      findings.push(oversizedFinding(file));
      continue;
    }
    const measured = measureFile(ts, { ...file, isTest: matchesAnyGlob(file.path, config.tests) }, thresholdsFor(file.path, config));
    findings.push(...measured.findings);
    functions.push(...measured.functions.filter((fn) => fn.lines >= thresholdsFor(fn.file, config).duplicateMinLines));
    edges.set(file.path, measured.relativeImports.flatMap((specifier) => resolveImport(file.path, specifier, paths) ?? []));
    exports.set(file.path, measured.exports);
  }
  findings.push(...genericNameFindings([...paths], config.genericNames), ...cycleFindings(edges), ...duplicateFindings(functions), ...unusedExportFindings(exports, (path) => matchesAnyGlob(path, config.entryPoints)));
  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule) || a.symbol.localeCompare(b.symbol));
}

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];

/** The measured file a relative import points at, trying the extensions and index files TypeScript tries. */
function resolveImport(from: string, specifier: string, paths: ReadonlySet<string>): string | null {
  const target = posix.normalize(posix.join(posix.dirname(from), specifier));
  const withoutJs = target.replace(/\.[cm]?jsx?$/, '');
  const candidates = [target, ...EXTENSIONS.map((extension) => `${withoutJs}${extension}`), ...EXTENSIONS.map((extension) => `${target}/index${extension}`)];
  return candidates.find((candidate) => paths.has(candidate)) ?? null;
}

/** Files and directories named for nothing in particular (utils, helpers, misc …), one finding per path segment. */
function genericNameFindings(paths: readonly string[], genericNames: readonly string[]): Finding[] {
  const generic = new Set(genericNames.map((name) => name.toLowerCase()));
  const seen = new Map<string, Finding>();
  for (const path of paths) {
    const segments = path.split('/');
    segments.forEach((segment, index) => {
      const isFile = index === segments.length - 1;
      const name = (isFile ? segment.replace(/\.[^.]+$/, '').replace(/\.(test|spec)$/, '') : segment).toLowerCase();
      if (!generic.has(name)) return;
      const named = segments.slice(0, index + 1).join('/');
      if (!seen.has(named)) {
        seen.set(named, { rule: 'generic-name', file: named, symbol: '(file)', line: 1, value: 1, limit: 0, message: `${isFile ? 'file' : 'directory'} name "${segment}" does not say what it holds; name it for its responsibility` });
      }
    });
  }
  return [...seen.values()];
}

/** Runtime import cycles between measured files (Tarjan's strongly connected components). */
function cycleFindings(edges: ReadonlyMap<string, string[]>): Finding[] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  let counter = 0;
  const connect = (node: string): void => {
    index.set(node, counter);
    low.set(node, counter);
    counter += 1;
    stack.push(node);
    onStack.add(node);
    for (const next of edges.get(node) ?? []) {
      if (!index.has(next)) {
        connect(next);
        low.set(node, Math.min(low.get(node)!, low.get(next)!));
      } else if (onStack.has(next)) {
        low.set(node, Math.min(low.get(node)!, index.get(next)!));
      }
    }
    if (low.get(node) !== index.get(node)) return;
    const component: string[] = [];
    let member: string;
    do {
      member = stack.pop()!;
      onStack.delete(member);
      component.push(member);
    } while (member !== node);
    const selfImport = component.length === 1 && (edges.get(node) ?? []).includes(node);
    if (component.length > 1 || selfImport) components.push(component.sort());
  };
  for (const node of [...edges.keys()].sort()) if (!index.has(node)) connect(node);
  return components.map((members) => ({
    rule: 'import-cycle',
    file: members[0]!,
    symbol: members.join(' <-> '),
    line: 1,
    value: members.length,
    limit: 0,
    message: `import cycle between ${members.length} file(s): ${members.join(', ')}`,
  }));
}

/** Functions whose bodies are identical once comments and whitespace are removed. */
function duplicateFindings(functions: readonly FunctionRecord[]): Finding[] {
  const groups = new Map<string, FunctionRecord[]>();
  for (const fn of functions) {
    const hash = createHash('sha256').update(fn.normalizedBody).digest('hex');
    groups.set(hash, [...(groups.get(hash) ?? []), fn]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .flatMap((group) =>
      group.map((fn) => {
        const others = group.filter((other) => other !== fn).map((other) => `${other.file} ${other.symbol}`);
        return { rule: 'duplicate-function' as const, file: fn.file, symbol: fn.symbol, line: fn.line, value: group.length, limit: 0, message: `same body as ${others.join('; ')}; extract one implementation` };
      }),
    );
}
