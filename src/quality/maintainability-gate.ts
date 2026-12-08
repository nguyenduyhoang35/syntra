import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import {
  ALLOWED_SIGNERS_PATH,
  analyzeSources,
  APPROVAL_NAMESPACE,
  APPROVALS_DIR,
  applyRatchet,
  baselineGrowth,
  DEFAULT_THRESHOLDS,
  growthDigest,
  judgeApprovals,
  MAINTAINABILITY_CONFIG_PATH,
  measureFile,
  parseAllowedSigners,
  parseApproval,
  parseMaintainabilityConfig,
  partitionSources,
  testTotals,
  type ApprovalKind,
  type BaselineSnapshot,
  type GrowthVerdict,
  type MaintainabilityConfig,
  type RatchetResult,
  type SignedApproval,
  type SourceFile,
  type TypeScriptApi,
} from '../core/maintainability';
import { onlyChangedUnder, readRevisionFiles, repositoryIdentity, resolveCommit, uncommittedPaths, workingTreeFiles } from '../shared/git-revision';
import { matchesAnyGlob } from '../shared/glob';
import { verifySshSignature } from '../shared/ssh-signature';
import { readProjectFile } from '../shared/project-fs';
import type { EvidenceSink, GateOutcome } from './engine';
import type { GateDefinition } from './gates';

/**
 * gate.maintainability (docs/engineering/quality-gates.md): measures TypeScript and JavaScript sources
 * and fails on findings that are new or worse than the accepted list in .syntra/maintainability.json,
 * and, given a base revision, on baseline growth that no approval covers. It reads files and git
 * objects only, and runs no project command.
 */
export const MAINTAINABILITY_GATE_ID = 'gate.maintainability';
export const isMaintainabilityGate = (id: string): boolean => id === MAINTAINABILITY_GATE_ID;
/** The base revision for the growth check when `gates run` is used, e.g. the target branch in CI. */
export const MAINTAINABILITY_BASE_ENV = 'SYNTRA_MAINTAINABILITY_BASE';

const LISTED = 10;
/** Never sources of the project: git data and installed packages. Everything else follows the settings. */
const NEVER_SOURCES = new Set(['.git', 'node_modules']);

/**
 * The TypeScript compiler used to parse sources: the project's own, else one installed next to Syntra
 * (a source checkout has it as a dev dependency; the published package does not ship it). Null when neither exists.
 */
export function projectTypeScript(root: string): TypeScriptApi | null {
  for (const base of [join(root, 'package.json'), __filename]) {
    try {
      return createRequire(base)('typescript') as TypeScriptApi;
    } catch {
      // Not installed at this location: try the next one.
    }
  }
  return null;
}

/** The compiler installed next to Syntra only: for a candidate revision, whose own packages must never run. */
export function syntraTypeScript(): TypeScriptApi | null {
  try {
    return createRequire(__filename)('typescript') as TypeScriptApi;
  } catch {
    return null;
  }
}

const CANARY = { path: 'canary.ts', text: 'export function canary(flag: boolean): number {\n  if (flag) return 1;\n  return 0;\n}\n' };

/** A parser that does not find the one branch of a known sample would report every project clean. */
function parserWorks(ts: TypeScriptApi): boolean {
  try {
    const measured = measureFile(ts, CANARY, { ...DEFAULT_THRESHOLDS, cyclomaticComplexity: 1 });
    return measured.functions.map((fn) => fn.symbol).join() === 'canary' && measured.findings.some((finding) => finding.rule === 'cyclomatic-complexity' && finding.value === 2);
  } catch {
    return false;
  }
}

export interface GrowthCheck {
  base: string;
  commit: string;
  /** The commit under check; null when the working tree has changes outside approval files. */
  candidate: string | null;
  repository: string | null;
  kind: ApprovalKind;
  growth: string[];
  digest: string;
  verdict: GrowthVerdict;
}

export type MaintainabilityAnalysis =
  | { state: 'measured'; config: MaintainabilityConfig; configFound: boolean; files: number; excluded: number; ratchet: RatchetResult; growth: GrowthCheck | null; passed: boolean }
  | { state: 'not-measured'; reason: string };

export interface AnalysisOptions {
  /** Undefined: the project's own package (Syntra's own with `candidate`). Null: none (NOT_VERIFIED). */
  typescript?: TypeScriptApi | null;
  /** A git revision to compare the baseline with; growth against it needs a signed approval. */
  base?: string;
  /** Measure this commit from git objects instead of the working tree; nothing of it is executed. */
  candidate?: string;
  /** `host/owner/name`; defaults to GITHUB_REPOSITORY or the origin remote. */
  repository?: string;
  /** Allowed-signers text trusted from outside the repository, for the first adoption only. */
  trustRoot?: string;
}

/** What the gate reads: a working tree or a commit. */
interface ProjectTree {
  paths: string[];
  read: (path: string) => string | null;
  /** The commit the tree is; null for a working tree with changes outside approval files. */
  commit: string | null;
}

function walk(root: string, prefix = ''): string[] {
  return readdirSync(join(root, prefix), { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return NEVER_SOURCES.has(entry.name) ? [] : walk(root, `${prefix}${entry.name}/`);
    return entry.isFile() ? [`${prefix}${entry.name}`] : [];
  });
}

/** Files git would commit, or every file outside `.git` and `node_modules` when the project is not a git work tree. */
const projectPaths = (root: string): string[] => workingTreeFiles(root) ?? walk(root).sort();

function workingTree(root: string): ProjectTree {
  const head = resolveCommit(root, 'HEAD');
  const changed = uncommittedPaths(root);
  const clean = changed !== null && changed.every((path) => path.startsWith(APPROVALS_DIR));
  return { paths: projectPaths(root), read: (path) => readProjectFile(root, path)?.toString('utf8') ?? null, commit: head && clean ? head : null };
}

function revisionTree(root: string, ref: string): { ok: true; tree: ProjectTree } | { ok: false; reason: string } {
  const revision = readRevisionFiles(root, ref, (path) => !path.split('/').some((segment) => NEVER_SOURCES.has(segment)));
  if (!revision.ok) return { ok: false, reason: `cannot read ${ref}: ${revision.error}` };
  return { ok: true, tree: { paths: [...revision.files.keys()].sort(), read: (path) => revision.files.get(path) ?? null, commit: revision.commit } };
}

function readSources(tree: ProjectTree, paths: readonly string[]): SourceFile[] {
  return paths.flatMap((path) => {
    const text = tree.read(path);
    return text === null ? [] : [{ path, text }];
  });
}

/** Files the protected globs match, by content digest; approvals, settings and signers are judged by meaning instead. */
function protectedFiles(tree: ProjectTree, globs: readonly string[]): Record<string, string> {
  const semantic = (path: string) => path.startsWith(APPROVALS_DIR) || path === MAINTAINABILITY_CONFIG_PATH || path === ALLOWED_SIGNERS_PATH;
  const files: Record<string, string> = {};
  for (const path of tree.paths) if (!semantic(path) && matchesAnyGlob(path, globs)) files[path] = `sha256:${createHash('sha256').update(tree.read(path) ?? '').digest('hex')}`;
  return files;
}

interface MeasuredTree {
  tree: ProjectTree;
  config: MaintainabilityConfig;
  sources: readonly SourceFile[];
  excluded: number;
}

function snapshotOf(ts: TypeScriptApi, { tree, config, sources, excluded }: MeasuredTree, protectedGlobs: readonly string[]): BaselineSnapshot {
  return { config, tests: testTotals(ts, sources, config), excludedSources: excluded, signers: parseAllowedSigners(tree.read(ALLOWED_SIGNERS_PATH) ?? ''), protectedFiles: protectedFiles(tree, protectedGlobs) };
}

/** Every approval file of the tree; a malformed one stops the check rather than being skipped. */
function readApprovals(tree: ProjectTree): { ok: true; approvals: SignedApproval[] } | { ok: false; reason: string } {
  const approvals: SignedApproval[] = [];
  for (const path of tree.paths.filter((item) => item.startsWith(APPROVALS_DIR))) {
    const parsed = parseApproval(path, tree.read(path) ?? '');
    if (!parsed.ok) return { ok: false, reason: parsed.error };
    approvals.push(parsed.approval);
  }
  return { ok: true, approvals };
}

interface GrowthInput {
  root: string;
  ts: TypeScriptApi;
  current: MeasuredTree;
  options: AnalysisOptions & { base: string };
}

/** The base revision's settings and files, read from git objects, against the tree under check. */
function growthCheck({ root, ts, current, options }: GrowthInput): { ok: true; check: GrowthCheck } | { ok: false; reason: string } {
  const baseCommit = resolveCommit(root, options.base);
  if (!baseCommit) return { ok: false, reason: `cannot read the base revision: "${options.base}" is not a revision here` };
  const base = revisionTree(root, baseCommit);
  if (!base.ok) return { ok: false, reason: `cannot read the base revision: ${base.reason}` };
  const parsed = parseMaintainabilityConfig(base.tree.read(MAINTAINABILITY_CONFIG_PATH));
  if (!parsed.ok) return { ok: false, reason: `${MAINTAINABILITY_CONFIG_PATH} at ${options.base} is invalid: ${parsed.errors.join('; ')}` };
  const { tree } = current;
  const approvals = readApprovals(tree);
  if (!approvals.ok) return approvals;
  const baseSplit = partitionSources(base.tree.paths, parsed.config);
  const before = snapshotOf(ts, { tree: base.tree, config: parsed.config, sources: readSources(base.tree, baseSplit.measured), excluded: baseSplit.excluded }, parsed.config.protected);
  const growth = baselineGrowth(before, snapshotOf(ts, current, parsed.config.protected));
  const digest = growthDigest(growth);
  const baseSigners = base.tree.read(ALLOWED_SIGNERS_PATH);
  const repository = options.repository ?? repositoryIdentity(root);
  const verdict = judgeApprovals(
    { growth, digest, repository, base: baseCommit, candidate: tree.commit, baseSigners, trustRoot: options.trustRoot ?? null, currentSigners: tree.read(ALLOWED_SIGNERS_PATH), approvals: approvals.approvals },
    { covers: (approved, candidate) => onlyChangedUnder(root, approved, candidate, APPROVALS_DIR), verify: (input) => verifySshSignature({ ...input, namespace: APPROVAL_NAMESPACE }) },
  );
  return { ok: true, check: { base: options.base, commit: baseCommit, candidate: tree.commit, repository, kind: baseSigners === null ? 'bootstrap' : 'change', growth, digest, verdict } };
}

/** The given parser; for a candidate commit only Syntra's own, never one the candidate could ship. */
function parserFor(root: string, options: AnalysisOptions): TypeScriptApi | null {
  if (options.typescript !== undefined) return options.typescript;
  return options.candidate ? syntraTypeScript() : projectTypeScript(root);
}

function treeOf(root: string, options: AnalysisOptions): { ok: true; tree: ProjectTree } | { ok: false; reason: string } {
  return options.candidate ? revisionTree(root, options.candidate) : { ok: true, tree: workingTree(root) };
}

/**
 * Reads the settings, lists the matching sources, measures them and, given a base, checks baseline growth.
 * With `candidate`, everything comes from that commit's git objects and only Syntra's own parser is used,
 * so a pull request under check cannot run code of its own.
 */
export function analyzeProject(root: string, options: AnalysisOptions = {}): MaintainabilityAnalysis {
  const read = treeOf(root, options);
  if (!read.ok) return { state: 'not-measured', reason: read.reason };
  const { tree } = read;
  const text = tree.read(MAINTAINABILITY_CONFIG_PATH);
  const parsed = parseMaintainabilityConfig(text);
  if (!parsed.ok) return { state: 'not-measured', reason: `${MAINTAINABILITY_CONFIG_PATH} is invalid: ${parsed.errors.join('; ')}` };
  const { config } = parsed;
  const { measured, excluded } = partitionSources(tree.paths, config);
  const sources = readSources(tree, measured);
  if (!sources.length) return { state: 'not-measured', reason: 'no TypeScript or JavaScript source matched; the gate measures only those languages' };
  const ts = parserFor(root, options);
  if (!ts) return { state: 'not-measured', reason: 'no typescript package is installed in the project; the gate parses sources with it (npm install --save-dev typescript)' };
  if (!parserWorks(ts)) return { state: 'not-measured', reason: 'the typescript package did not measure a known sample correctly; the measurement cannot be trusted' };
  const ratchet = applyRatchet(analyzeSources(ts, sources, config), config.accepted);
  const growth = options.base ? growthCheck({ root, ts, current: { tree, config, sources, excluded }, options: { ...options, base: options.base } }) : { ok: true as const, check: null };
  if (!growth.ok) return { state: 'not-measured', reason: growth.reason };
  const { check } = growth;
  const verdict = check?.verdict;
  if (verdict && !verdict.approved && verdict.unverifiable) return { state: 'not-measured', reason: `the approval cannot be checked: ${verdict.reason}` };
  return { state: 'measured', config, configFound: text !== null, files: sources.length, excluded, ratchet, growth: check, passed: ratchet.passed && (check?.verdict.approved ?? true) };
}

const listed = (items: string[]) => `${items.slice(0, LISTED).join('; ')}${items.length > LISTED ? `; … ${items.length - LISTED} more` : ''}`;

/** One line per finding, for the evidence file and the CLI report. */
export function describeFindings(ratchet: RatchetResult, statuses: ReadonlyArray<string>): string[] {
  return ratchet.findings.filter((finding) => statuses.includes(finding.status)).map((finding) => `${finding.status}: ${finding.file}:${finding.line} ${finding.symbol} [${finding.rule}] ${finding.message}${finding.accepted && finding.status === 'worsened' ? ` (accepted ${finding.accepted.value})` : ''}`);
}

/** The growth against the base, one line each, when it is not approved. */
export function describeGrowth(growth: GrowthCheck | null): string[] {
  if (!growth || growth.verdict.approved) return [];
  return [`baseline growth against ${growth.base} (${growth.commit.slice(0, 12)}), ${growth.verdict.reason}:`, ...growth.growth.map((item) => `  ${item}`)];
}

export function summaryLine(analysis: Extract<MaintainabilityAnalysis, { state: 'measured' }>): string {
  const { counts } = analysis.ratchet;
  const growth = analysis.growth ? `; ${analysis.growth.growth.length} baseline change(s) against ${analysis.growth.base}${analysis.growth.growth.length ? (analysis.growth.verdict.approved ? ', approved' : ', not approved') : ''}` : '';
  return `${analysis.files} file(s), ${analysis.excluded} excluded: ${counts.new} new, ${counts.worsened} worsened, ${counts.debt} accepted debt, ${counts.exemption} exempted, ${counts['false-positive']} false positive(s)${growth}`;
}

export class MaintainabilityGate {
  constructor(private readonly ctx: { root: string; evidence: EvidenceSink; typescript?: TypeScriptApi | null; base?: string; candidate?: string; repository?: string; trustRoot?: string }) {}

  run(definition: GateDefinition): GateOutcome {
    const { root, typescript, candidate, repository, trustRoot } = this.ctx;
    const base = this.ctx.base ?? process.env[MAINTAINABILITY_BASE_ENV];
    let analysis: MaintainabilityAnalysis;
    try {
      analysis = analyzeProject(root, { ...(typescript === undefined ? {} : { typescript }), ...(base ? { base } : {}), ...(candidate ? { candidate } : {}), ...(repository ? { repository } : {}), ...(trustRoot ? { trustRoot } : {}) });
    } catch (error) {
      return this.outcome(definition, 'NOT_VERIFIED', `the measurement failed: ${(error as Error).message}`, { error: (error as Error).message });
    }
    if (analysis.state === 'not-measured') return this.outcome(definition, 'NOT_VERIFIED', analysis.reason, analysis);
    const summary = { counts: analysis.ratchet.counts, files: analysis.files, excluded: analysis.excluded, improved: analysis.ratchet.improved, growth: analysis.growth, findings: analysis.ratchet.findings };
    if (!analysis.passed) return this.outcome(definition, 'FAIL', `${summaryLine(analysis)}. ${listed([...describeFindings(analysis.ratchet, ['new', 'worsened']), ...describeGrowth(analysis.growth)])}`, summary);
    const tighten = analysis.ratchet.improved.length ? `; ${analysis.ratchet.improved.length} accepted finding(s) improved or resolved: run foundation maintainability --tighten` : '';
    return this.outcome(definition, 'PASS', `${summaryLine(analysis)}${tighten}`, summary);
  }

  private outcome(definition: GateDefinition, status: GateOutcome['status'], reason: string, summary: unknown): GateOutcome {
    const stored = this.ctx.evidence.write(definition.id, 'summary.json', JSON.stringify(summary, null, 2));
    return { status, reason, command: `built-in ${definition.id}`, exitCode: null, evidence: [{ type: 'artifact', artifact: stored.path, checksum: stored.checksum }], checksum: stored.checksum };
  }
}
