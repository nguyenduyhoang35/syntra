import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  baselineEntries,
  compareFindings,
  FINDINGS_BASELINE_PATH,
  findingsGrowth,
  fingerprintFindings,
  parseFindingsBaseline,
  parseSarif,
  type BaselineEntry,
  type FindingsComparison,
  type FingerprintedFinding,
  type SarifFinding,
} from '../core/findings';
import { ALLOWED_SIGNERS_PATH, APPROVAL_NAMESPACE, APPROVALS_DIR, growthDigest, judgeApprovals, parseAllowedSigners, parseApproval, type ApprovalKind, type GrowthVerdict, type SignedApproval } from '../core/maintainability';
import { onlyChangedUnder, readRevisionFiles, repositoryIdentity, resolveCommit, uncommittedPaths } from '../shared/git-revision';
import { readProjectFile } from '../shared/project-fs';
import { redactText } from '../shared/redact';
import { verifySshSignature } from '../shared/ssh-signature';
import type { EvidenceSink, GateEvidenceItem, GateOutcome } from './engine';
import { programExists, runCommand, type CommandOutcome } from './execute';
import type { GateDefinition } from './gates';
import { matchFiles } from './report-files';
import type { GateConfig } from './resolve';

/**
 * gate.findings (docs/engineering/quality-gates.md): reads the SARIF 2.1.0 report of an external tool
 * (linter, static analyser, project checker) and fails on findings that are new or more severe than
 * the accepted list in .syntra/findings-baseline.json; given a base revision, it also fails on baseline
 * growth that no signed approval covers.
 */
export const FINDINGS_GATE_ID = 'gate.findings';
export const isFindingsGate = (id: string): boolean => id === FINDINGS_GATE_ID;
/** The base revision for the growth check when `gates run` is used, e.g. the target branch in CI. */
export const FINDINGS_BASE_ENV = 'SYNTRA_FINDINGS_BASE';
export const DEFAULT_FINDINGS_ARTIFACT = '.syntra/reports/findings.sarif';

const LISTED = 10;
/** Shell exit codes for a missing executable: POSIX sh 127, Windows cmd 9009. */
const COMMAND_NOT_FOUND = new Set([127, 9009]);

export interface FindingsOptions {
  /** Path or glob of the SARIF file(s), relative to the project. */
  artifact?: string;
  /** A git revision to compare the baseline with; growth against it needs a signed approval. */
  base?: string;
  /** `host/owner/name`; defaults to GITHUB_REPOSITORY or the origin remote. */
  repository?: string;
  /** Allowed-signers text trusted from outside the repository, for the first adoption only. */
  trustRoot?: string;
}

export interface FindingsGrowthCheck {
  base: string;
  commit: string;
  /** The commit under check; null when the baseline or the signers have uncommitted changes. */
  candidate: string | null;
  repository: string | null;
  kind: ApprovalKind;
  growth: string[];
  digest: string;
  verdict: GrowthVerdict;
}

export type FindingsAnalysis =
  | { state: 'measured'; reports: string[]; findings: FingerprintedFinding[]; baselineFound: boolean; comparison: FindingsComparison; growth: FindingsGrowthCheck | null; passed: boolean }
  | { state: 'not-measured'; reason: string };

type Failure = { ok: false; reason: string };

/** The SARIF files the artifact path names, parsed; none, or one that does not parse, is a failure. */
function readReports(root: string, artifact: string): { ok: true; reports: string[]; findings: SarifFinding[] } | Failure {
  const files = matchFiles(root, artifact);
  if (!files.length) return { ok: false, reason: `${artifact} not found; make the tool write SARIF 2.1.0 there, or set gates["${FINDINGS_GATE_ID}"].artifact` };
  const findings: SarifFinding[] = [];
  for (const file of files) {
    const parsed = parseSarif(readFileSync(file, 'utf8'), root);
    const name = relative(root, file).replace(/\\/g, '/');
    if (!parsed.ok) return { ok: false, reason: `${name} is not a SARIF 2.1.0 report this gate reads: ${parsed.error}` };
    findings.push(...parsed.findings);
  }
  return { ok: true, reports: files.map((file) => relative(root, file).replace(/\\/g, '/')), findings };
}

/** Reads one line of a project file, caching each file; null when it cannot be read. */
function lineReader(root: string): (file: string, line: number) => string | null {
  const cache = new Map<string, string[] | null>();
  const linesOf = (file: string): string[] | null => {
    if (!cache.has(file)) {
      let content: Buffer | null = null;
      try {
        content = readProjectFile(root, file);
      } catch {
        content = null;
      }
      cache.set(file, content === null ? null : content.toString('utf8').split(/\r?\n/));
    }
    return cache.get(file)!;
  };
  return (file, line) => linesOf(file)?.[line - 1] ?? null;
}

/** Every approval file in the working tree; a malformed one stops the check rather than being skipped. */
function readApprovals(root: string): { ok: true; approvals: SignedApproval[] } | Failure {
  let names: string[];
  try {
    names = readdirSync(join(root, APPROVALS_DIR)).filter((name) => statSync(join(root, APPROVALS_DIR, name)).isFile()).sort();
  } catch {
    return { ok: true, approvals: [] };
  }
  const approvals: SignedApproval[] = [];
  for (const name of names) {
    const path = `${APPROVALS_DIR}${name}`;
    const parsed = parseApproval(path, readProjectFile(root, path)?.toString('utf8') ?? '');
    if (!parsed.ok) return { ok: false, reason: parsed.error };
    approvals.push(parsed.approval);
  }
  return { ok: true, approvals };
}

const text = (root: string, path: string): string | null => readProjectFile(root, path)?.toString('utf8') ?? null;

/** Signers the current revision adds to those of the base: they could approve later growth, so they are growth too. */
function signerGrowth(base: string | null, current: string | null): string[] {
  const known = new Set(parseAllowedSigners(base ?? '').flatMap((entry) => entry.principals.map((principal) => `${principal} ${entry.fingerprint}`)));
  return parseAllowedSigners(current ?? '').flatMap((entry) => entry.principals.filter((principal) => !known.has(`${principal} ${entry.fingerprint}`)).map((principal) => `signer added ${principal} ${entry.fingerprint}`));
}

/** HEAD, when the baseline and the signers have no uncommitted change: the commit an approval must name. */
function candidateCommit(root: string): string | null {
  const head = resolveCommit(root, 'HEAD');
  const changed = uncommittedPaths(root);
  if (!head || changed === null) return null;
  return changed.some((path) => path === FINDINGS_BASELINE_PATH || path === ALLOWED_SIGNERS_PATH) ? null : head;
}

/** The base revision's baseline and signers, read from git objects, against the working tree's. */
export function findingsGrowthCheck(root: string, current: readonly BaselineEntry[], options: FindingsOptions & { base: string }): { ok: true; check: FindingsGrowthCheck } | Failure {
  const commit = resolveCommit(root, options.base);
  if (!commit) return { ok: false, reason: `cannot read the base revision: "${options.base}" is not a revision here` };
  const read = readRevisionFiles(root, commit, (path) => path === FINDINGS_BASELINE_PATH || path === ALLOWED_SIGNERS_PATH);
  if (!read.ok) return { ok: false, reason: `cannot read the base revision: ${read.error}` };
  const before = parseFindingsBaseline(read.files.get(FINDINGS_BASELINE_PATH) ?? null);
  if (!before.ok) return { ok: false, reason: `at ${options.base}: ${before.error}` };
  const approvals = readApprovals(root);
  if (!approvals.ok) return approvals;
  const baseSigners = read.files.get(ALLOWED_SIGNERS_PATH) ?? null;
  const currentSigners = text(root, ALLOWED_SIGNERS_PATH);
  const growth = [...findingsGrowth(before.entries, current), ...signerGrowth(baseSigners, currentSigners)];
  const digest = growthDigest(growth);
  const repository = options.repository ?? repositoryIdentity(root);
  const candidate = candidateCommit(root);
  const verdict = judgeApprovals(
    { growth, digest, repository, base: commit, candidate, baseSigners, trustRoot: options.trustRoot ?? null, currentSigners, approvals: approvals.approvals },
    { covers: (approved, under) => onlyChangedUnder(root, approved, under, APPROVALS_DIR), verify: (input) => verifySshSignature({ ...input, namespace: APPROVAL_NAMESPACE }) },
  );
  return { ok: true, check: { base: options.base, commit, candidate, repository, kind: baseSigners === null ? 'bootstrap' : 'change', growth, digest, verdict } };
}

/** The current findings, fingerprinted against the working tree. */
export function currentFindings(root: string, artifact = DEFAULT_FINDINGS_ARTIFACT): { ok: true; reports: string[]; findings: FingerprintedFinding[] } | Failure {
  const reports = readReports(root, artifact);
  if (!reports.ok) return reports;
  return { ok: true, reports: reports.reports, findings: fingerprintFindings(reports.findings, lineReader(root)) };
}

/** Reads the reports and the baseline, compares them and, given a base, checks baseline growth. */
export function analyzeFindings(root: string, options: FindingsOptions = {}): FindingsAnalysis {
  const current = currentFindings(root, options.artifact);
  if (!current.ok) return { state: 'not-measured', reason: current.reason };
  const baseline = parseFindingsBaseline(text(root, FINDINGS_BASELINE_PATH));
  if (!baseline.ok) return { state: 'not-measured', reason: baseline.error };
  const comparison = compareFindings(current.findings, baseline.entries);
  const growth = options.base ? findingsGrowthCheck(root, baseline.entries, { ...options, base: options.base }) : { ok: true as const, check: null };
  if (!growth.ok) return { state: 'not-measured', reason: growth.reason };
  const verdict = growth.check?.verdict;
  if (verdict && !verdict.approved && verdict.unverifiable) return { state: 'not-measured', reason: `the approval cannot be checked: ${verdict.reason}` };
  const passed = !comparison.added.length && !comparison.worsened.length && (verdict?.approved ?? true);
  return { state: 'measured', reports: current.reports, findings: current.findings, baselineFound: baseline.found, comparison, growth: growth.check, passed };
}

const where = (finding: SarifFinding): string => `${finding.file || '(no file)'}${finding.line === null ? '' : `:${finding.line}`}`;
const listed = (items: string[]): string => `${items.slice(0, LISTED).join('; ')}${items.length > LISTED ? `; … ${items.length - LISTED} more` : ''}`;

/** One line per new or more severe finding, for the evidence and the CLI report. */
export function describeFindingChanges(comparison: FindingsComparison): string[] {
  return [
    ...comparison.added.map((finding) => `new: ${where(finding)} [${finding.rule}] ${finding.message}`),
    ...comparison.worsened.map(({ finding, accepted }) => `worsened: ${where(finding)} [${finding.rule}] ${accepted.level} -> ${finding.level} ${finding.message}`),
  ];
}

/** The growth against the base, one line each, when it is not approved. */
export function describeFindingsGrowth(growth: FindingsGrowthCheck | null): string[] {
  if (!growth || growth.verdict.approved) return [];
  return [`baseline growth against ${growth.base} (${growth.commit.slice(0, 12)}), ${growth.verdict.reason}:`, ...growth.growth.map((item) => `  ${item}`)];
}

export function findingsSummary(analysis: Extract<FindingsAnalysis, { state: 'measured' }>): string {
  const { added, worsened, fixed, unchanged } = analysis.comparison;
  const growth = analysis.growth ? `; ${analysis.growth.growth.length} baseline change(s) against ${analysis.growth.base}${analysis.growth.growth.length ? (analysis.growth.verdict.approved ? ', approved' : ', not approved') : ''}` : '';
  return `${analysis.findings.length} finding(s) in ${analysis.reports.length} report(s): ${added.length} new, ${worsened.length} more severe, ${unchanged} accepted, ${fixed.length} fixed${growth}`;
}

interface FindingsGateContext {
  root: string;
  config: GateConfig;
  evidence: EvidenceSink;
  exec?: typeof runCommand;
  signal?: AbortSignal;
  /** Overrides the configured base and SYNTRA_FINDINGS_BASE. */
  base?: string;
  repository?: string;
  trustRoot?: string;
}

interface CommandStep {
  evidence: GateEvidenceItem[];
  exitCode: number | null;
  startedMs: number;
  problem: string | null;
}

export class FindingsGate {
  constructor(private readonly ctx: FindingsGateContext) {}

  async run(definition: GateDefinition): Promise<GateOutcome> {
    const entry = this.ctx.config.gates?.[definition.id] ?? {};
    const artifact = entry.artifact ?? DEFAULT_FINDINGS_ARTIFACT;
    const step = entry.command ? await this.execute(definition, entry.command, entry.timeoutMs ?? definition.timeoutMs) : null;
    const base = { command: entry.command ?? `built-in ${definition.id}`, exitCode: step?.exitCode ?? null, evidence: step?.evidence ?? [] };
    const problem = step ? (step.problem ?? this.staleReport(artifact, step.startedMs)) : null;
    if (problem) return { ...base, status: 'NOT_VERIFIED', reason: problem, checksum: null };
    return this.outcome(definition, base, this.analyze(artifact, entry.base));
  }

  /** The analysis, with the base from the context, gates.json or SYNTRA_FINDINGS_BASE; an error is NOT_VERIFIED. */
  private analyze(artifact: string, configuredBase: string | undefined): FindingsAnalysis {
    const { root, repository, trustRoot } = this.ctx;
    const base = this.ctx.base ?? configuredBase ?? process.env[FINDINGS_BASE_ENV];
    try {
      return analyzeFindings(root, { artifact, ...(base ? { base } : {}), ...(repository ? { repository } : {}), ...(trustRoot ? { trustRoot } : {}) });
    } catch (error) {
      return { state: 'not-measured', reason: `the findings could not be read: ${(error as Error).message}` };
    }
  }

  private outcome(definition: GateDefinition, base: Omit<GateOutcome, 'status' | 'reason' | 'checksum'>, analysis: FindingsAnalysis): GateOutcome {
    const summary = analysis.state === 'measured' ? { reports: analysis.reports, comparison: { new: analysis.comparison.added, worsened: analysis.comparison.worsened, fixed: analysis.comparison.fixed, accepted: analysis.comparison.unchanged }, growth: analysis.growth } : analysis;
    const stored = this.ctx.evidence.write(definition.id, 'summary.json', JSON.stringify(summary, null, 2));
    const evidence = [...base.evidence, { type: 'artifact' as const, artifact: stored.path, checksum: stored.checksum }];
    const result = { ...base, evidence, checksum: stored.checksum };
    if (analysis.state === 'not-measured') return { ...result, status: 'NOT_VERIFIED', reason: analysis.reason };
    const line = findingsSummary(analysis);
    if (!analysis.passed) return { ...result, status: 'FAIL', reason: `${line}. ${listed([...describeFindingChanges(analysis.comparison), ...describeFindingsGrowth(analysis.growth)])}` };
    const update = analysis.comparison.fixed.length ? '; run gates findings baseline to drop the fixed ones' : '';
    return { ...result, status: 'PASS', reason: `${line}${update}` };
  }

  /** Runs the configured tool; a non-zero exit is expected when it finds something, a missing program is not. */
  private async execute(definition: GateDefinition, command: string, timeoutMs: number): Promise<CommandStep> {
    const startedMs = Date.now();
    const outcome: CommandOutcome = await (this.ctx.exec ?? runCommand)(command, { cwd: this.ctx.root, timeoutMs, ...(this.ctx.signal ? { signal: this.ctx.signal } : {}) });
    const header = `$ ${redactText(command).text}\n# exit code: ${outcome.exitCode ?? 'none'}${outcome.interrupted ? ` (${outcome.interrupted})` : ''}\n`;
    const log = this.ctx.evidence.write(definition.id, 'log', `${header}${redactText(outcome.output).text}`);
    const evidence: GateEvidenceItem[] = [{ type: 'artifact', artifact: log.path, checksum: log.checksum }];
    if (outcome.exitCode !== null) evidence.unshift({ type: 'command', command: redactText(command).text, exitCode: outcome.exitCode, startedAt: new Date(startedMs).toISOString(), durationMs: Date.now() - startedMs });
    return { evidence, exitCode: outcome.exitCode, startedMs, problem: commandProblem(outcome, command, this.ctx.root, timeoutMs) };
  }

  /** A report the configured command did not write in this run says nothing about the current code. */
  private staleReport(artifact: string, startedMs: number): string | null {
    const files = matchFiles(this.ctx.root, artifact);
    const old = files.filter((file) => statSync(file).mtimeMs < startedMs - 2000);
    return old.length ? `${relative(this.ctx.root, old[0]!).replace(/\\/g, '/')} was not updated by the configured command (stale)` : null;
  }
}

function commandProblem(outcome: CommandOutcome, command: string, cwd: string, timeoutMs: number): string | null {
  if (outcome.interrupted === 'timeout') return `timed out after ${timeoutMs} ms`;
  if (outcome.interrupted === 'cancelled') return 'cancelled';
  if (outcome.exitCode === null) return `could not start: ${outcome.error ?? 'unknown error'}`;
  if (COMMAND_NOT_FOUND.has(outcome.exitCode) || (outcome.exitCode !== 0 && !programExists(command, cwd))) return `command not found (exit code ${outcome.exitCode}); install the tool or configure another command`;
  return null;
}

/** The baseline that accepts exactly the current findings, and how it differs from the one on disk. */
export function refreshedBaseline(root: string, artifact?: string): { ok: true; entries: BaselineEntry[]; before: number; added: number; removed: number } | Failure {
  const current = currentFindings(root, artifact);
  if (!current.ok) return current;
  const existing = parseFindingsBaseline(text(root, FINDINGS_BASELINE_PATH));
  if (!existing.ok) return { ok: false, reason: existing.error };
  const entries = baselineEntries(current.findings);
  const kept = new Set(existing.entries.map((entry) => entry.fingerprint));
  const added = entries.filter((entry) => !kept.has(entry.fingerprint)).length;
  return { ok: true, entries, before: existing.entries.length, added, removed: existing.entries.length - (entries.length - added) };
}
