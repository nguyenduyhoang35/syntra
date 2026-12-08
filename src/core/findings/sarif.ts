/** SARIF result levels, from least to most severe. */
export const FINDING_LEVELS = ['none', 'note', 'warning', 'error'] as const;
export type FindingLevel = (typeof FINDING_LEVELS)[number];

/** One result of an external analysis tool, located in the project. */
export interface SarifFinding {
  rule: string;
  level: FindingLevel;
  /** Repository-relative path with `/` separators; empty when the result names no file. */
  file: string;
  /** 1-based start line; null when the result names no line. */
  line: number | null;
  message: string;
}

export type SarifParse = { ok: true; findings: SarifFinding[] } | { ok: false; error: string };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isLevel = (value: unknown): value is FindingLevel => (FINDING_LEVELS as readonly unknown[]).includes(value);

/** Severity rank of a level: a higher rank is more severe. */
export const levelRank = (level: FindingLevel): number => FINDING_LEVELS.indexOf(level);

function decode(uri: string): string {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
}

/** `file:///repo/src/A.java`, `./src/A.java` or `src\\A.java` → `src/A.java`, relative to `root` when given. */
export function normalizeUri(uri: string, root = ''): string {
  let path = decode(uri.replace(/^file:\/\//i, '')).replace(/\\/g, '/');
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
  const prefix = root.replace(/\\/g, '/').replace(/\/+$/, '');
  if (prefix && path.toLowerCase().startsWith(`${prefix.toLowerCase()}/`)) path = path.slice(prefix.length + 1);
  return path.replace(/^(\.\/)+/, '');
}

/** A result suppressed in source (and not rejected) is not a finding. */
function suppressed(result: Json): boolean {
  const list = result.suppressions;
  return Array.isArray(list) && list.some((item) => isObject(item) && item.status !== 'rejected' && item.status !== 'underReview');
}

function ruleOf(result: Json): string | null {
  if (typeof result.ruleId === 'string' && result.ruleId.trim()) return result.ruleId.trim();
  const rule = result.rule;
  return isObject(rule) && typeof rule.id === 'string' && rule.id.trim() ? rule.id.trim() : null;
}

function locationOf(result: Json, root: string): { file: string; line: number | null } {
  const first: unknown = Array.isArray(result.locations) ? result.locations[0] : undefined;
  const physical = isObject(first) ? first.physicalLocation : undefined;
  if (!isObject(physical)) return { file: '', line: null };
  const artifact = physical.artifactLocation;
  const file = isObject(artifact) && typeof artifact.uri === 'string' ? normalizeUri(artifact.uri, root) : '';
  const region = physical.region;
  const line = isObject(region) && Number.isInteger(region.startLine) && (region.startLine as number) > 0 ? (region.startLine as number) : null;
  return { file, line };
}

function messageOf(result: Json): string {
  const message = result.message;
  if (!isObject(message)) return '';
  const text = typeof message.text === 'string' ? message.text : typeof message.markdown === 'string' ? message.markdown : '';
  return text.replace(/\s+/g, ' ').trim();
}

function findingOf(result: unknown, where: string, root: string): SarifFinding | string | null {
  if (!isObject(result)) return `${where} is not an object`;
  if (suppressed(result)) return null;
  const rule = ruleOf(result);
  if (!rule) return `${where} has no ruleId`;
  if (result.level !== undefined && !isLevel(result.level)) return `${where} has level ${JSON.stringify(result.level)}; expected error, warning, note or none`;
  return { rule, level: isLevel(result.level) ? result.level : 'warning', ...locationOf(result, root), message: messageOf(result) };
}

function runFindings(run: unknown, index: number, root: string): SarifFinding[] | string {
  if (!isObject(run)) return `runs[${index}] is not an object`;
  if (run.results === undefined) return [];
  if (!Array.isArray(run.results)) return `runs[${index}].results is not a list`;
  const findings: SarifFinding[] = [];
  for (const [position, result] of run.results.entries()) {
    const finding = findingOf(result, `runs[${index}].results[${position}]`, root);
    if (typeof finding === 'string') return finding;
    if (finding) findings.push(finding);
  }
  return findings;
}

/**
 * Reads a SARIF 2.1.0 log: every result of every run, except results suppressed in source. A log
 * that is not SARIF 2.1.0, or a result without a rule id or with an unknown level, is an error, so a
 * broken report is never read as "no findings".
 */
export function parseSarif(text: string, root = ''): SarifParse {
  let log: unknown;
  try {
    log = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `not JSON: ${(error as Error).message}` };
  }
  if (!isObject(log) || log.version !== '2.1.0') return { ok: false, error: 'not a SARIF 2.1.0 log (version must be "2.1.0")' };
  if (!Array.isArray(log.runs)) return { ok: false, error: 'a SARIF log needs a "runs" list' };
  const findings: SarifFinding[] = [];
  for (const [index, run] of log.runs.entries()) {
    const found = runFindings(run, index, root);
    if (typeof found === 'string') return { ok: false, error: found };
    findings.push(...found);
  }
  return { ok: true, findings };
}
