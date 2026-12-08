import { createHash } from 'node:crypto';
import { levelRank, type FindingLevel, type SarifFinding } from './sarif';

/** The findings a project accepted: existing ones do not fail the gate, new or more severe ones do. */
export const FINDINGS_BASELINE_PATH = '.syntra/findings-baseline.json';

/** A finding with a fingerprint that does not change when lines move or whitespace changes. */
export interface FingerprintedFinding extends SarifFinding {
  fingerprint: string;
}

export interface BaselineEntry {
  fingerprint: string;
  rule: string;
  file: string;
  level: FindingLevel;
  message: string;
}

export type BaselineParse = { ok: true; entries: BaselineEntry[]; found: boolean } | { ok: false; error: string };

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const sha256 = (text: string): string => `sha256:${createHash('sha256').update(text).digest('hex')}`;
const byPosition = (a: SarifFinding, b: SarifFinding): number => (a.line ?? 0) - (b.line ?? 0) || a.message.localeCompare(b.message);

/**
 * Fingerprints from the rule, the file and the text of the flagged line (whitespace collapsed), or the
 * message when the line cannot be read. Identical keys are numbered in line order, so two equal
 * findings in one file stay two entries and a moved line keeps its fingerprint.
 */
export function fingerprintFindings(findings: readonly SarifFinding[], readLine: (file: string, line: number) => string | null): FingerprintedFinding[] {
  const keyed = findings.map((finding) => {
    const line = finding.file && finding.line !== null ? readLine(finding.file, finding.line) : null;
    const content = line === null ? `message:${collapse(finding.message)}` : `line:${collapse(line)}`;
    return { finding, key: `${finding.rule}\n${finding.file}\n${content}` };
  });
  const groups = new Map<string, SarifFinding[]>();
  for (const { finding, key } of keyed) groups.set(key, [...(groups.get(key) ?? []), finding]);
  const fingerprints = new Map<SarifFinding, string>();
  for (const [key, group] of groups) [...group].sort(byPosition).forEach((finding, ordinal) => fingerprints.set(finding, sha256(`${key}\n${ordinal}`)));
  return findings.map((finding) => ({ ...finding, fingerprint: fingerprints.get(finding)! }));
}

const entryOrder = (a: BaselineEntry, b: BaselineEntry): number => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule) || a.fingerprint.localeCompare(b.fingerprint);

/** The baseline that accepts exactly these findings, in a stable order. */
export function baselineEntries(findings: readonly FingerprintedFinding[]): BaselineEntry[] {
  const unique = new Map(findings.map(({ fingerprint, rule, file, level, message }) => [fingerprint, { fingerprint, rule, file, level, message }]));
  return [...unique.values()].sort(entryOrder);
}

export function serializeFindingsBaseline(entries: readonly BaselineEntry[]): string {
  return `${JSON.stringify({ version: 1, findings: [...entries].sort(entryOrder) }, null, 2)}\n`;
}

const isEntry = (value: unknown): value is BaselineEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  const strings = ['fingerprint', 'rule', 'file', 'message'].every((key) => typeof entry[key] === 'string');
  return strings && /^sha256:[0-9a-f]{64}$/.test(entry.fingerprint as string) && ['none', 'note', 'warning', 'error'].includes(entry.level as string);
};

/** Null text (no file) is an empty baseline; a file that is not a valid baseline is an error, never "accept nothing". */
export function parseFindingsBaseline(text: string | null): BaselineParse {
  if (text === null) return { ok: true, entries: [], found: false };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `${FINDINGS_BASELINE_PATH} is not JSON: ${(error as Error).message}` };
  }
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  if (record.version !== 1 || !Array.isArray(record.findings)) return { ok: false, error: `${FINDINGS_BASELINE_PATH} must be { "version": 1, "findings": [...] }` };
  const bad = record.findings.findIndex((entry) => !isEntry(entry));
  if (bad >= 0) return { ok: false, error: `${FINDINGS_BASELINE_PATH}: findings[${bad}] needs fingerprint (sha256:…), rule, file, level and message` };
  return { ok: true, entries: record.findings as BaselineEntry[], found: true };
}

export interface FindingsComparison {
  added: FingerprintedFinding[];
  worsened: Array<{ finding: FingerprintedFinding; accepted: BaselineEntry }>;
  fixed: BaselineEntry[];
  unchanged: number;
}

/** Current findings against the accepted ones: new, more severe, unchanged, and accepted ones that are gone. */
export function compareFindings(current: readonly FingerprintedFinding[], baseline: readonly BaselineEntry[]): FindingsComparison {
  const accepted = new Map(baseline.map((entry) => [entry.fingerprint, entry]));
  const seen = new Set(current.map((finding) => finding.fingerprint));
  const comparison: FindingsComparison = { added: [], worsened: [], fixed: baseline.filter((entry) => !seen.has(entry.fingerprint)), unchanged: 0 };
  for (const finding of current) {
    const entry = accepted.get(finding.fingerprint);
    if (!entry) comparison.added.push(finding);
    else if (levelRank(finding.level) > levelRank(entry.level)) comparison.worsened.push({ finding, accepted: entry });
    else comparison.unchanged += 1;
  }
  return comparison;
}

/** What the baseline accepts now that it did not accept at the base: entries added or made more severe. */
export function findingsGrowth(before: readonly BaselineEntry[], after: readonly BaselineEntry[]): string[] {
  const earlier = new Map(before.map((entry) => [entry.fingerprint, entry]));
  return [...after].sort(entryOrder).flatMap((entry) => {
    const old = earlier.get(entry.fingerprint);
    if (!old) return [`finding added ${entry.fingerprint} ${entry.rule} ${entry.file}`];
    return levelRank(entry.level) > levelRank(old.level) ? [`finding level raised ${entry.fingerprint} ${entry.rule} ${entry.file} ${old.level} -> ${entry.level}`] : [];
  });
}
