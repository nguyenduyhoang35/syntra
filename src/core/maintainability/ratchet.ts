import { findingKey, type AcceptanceKind, type AcceptedFinding, type Finding } from './model';

/**
 * How a finding stands against the accepted list.
 * - new: not accepted; fails the gate.
 * - worsened: accepted at a lower value; fails the gate.
 * - debt / exemption / false-positive: accepted at this value or higher.
 */
export type FindingStatus = 'new' | 'worsened' | AcceptanceKind;

export interface ClassifiedFinding extends Finding {
  status: FindingStatus;
  accepted?: AcceptedFinding;
}

export interface RatchetResult {
  findings: ClassifiedFinding[];
  /** Accepted entries no longer found, or found at a lower value: the baseline can be tightened. */
  improved: Array<{ accepted: AcceptedFinding; value: number | null }>;
  counts: Record<FindingStatus, number>;
  passed: boolean;
}

export function applyRatchet(findings: readonly Finding[], accepted: readonly AcceptedFinding[]): RatchetResult {
  const acceptedByKey = new Map(accepted.map((entry) => [findingKey(entry), entry]));
  const foundByKey = new Map(findings.map((finding) => [findingKey(finding), finding]));
  const classified = findings.map((finding): ClassifiedFinding => {
    const entry = acceptedByKey.get(findingKey(finding));
    if (!entry) return { ...finding, status: 'new' };
    return { ...finding, status: finding.value > entry.value ? 'worsened' : entry.kind, accepted: entry };
  });
  const improved = accepted.flatMap((entry): RatchetResult['improved'] => {
    const found = foundByKey.get(findingKey(entry));
    if (!found) return [{ accepted: entry, value: null }];
    return found.value < entry.value ? [{ accepted: entry, value: found.value }] : [];
  });
  const counts: Record<FindingStatus, number> = { new: 0, worsened: 0, debt: 0, exemption: 0, 'false-positive': 0 };
  for (const finding of classified) counts[finding.status] += 1;
  return { findings: classified, improved, counts, passed: counts.new === 0 && counts.worsened === 0 };
}

/** The accepted list with resolved entries dropped and improved values lowered; nothing is added or raised. */
export function tighten(findings: readonly Finding[], accepted: readonly AcceptedFinding[]): AcceptedFinding[] {
  const foundByKey = new Map(findings.map((finding) => [findingKey(finding), finding]));
  return accepted.flatMap((entry) => {
    const found = foundByKey.get(findingKey(entry));
    return found ? [{ ...entry, value: Math.min(entry.value, found.value) }] : [];
  });
}

/**
 * The tightened list plus every new or worsened finding recorded as debt with the given reason. This
 * is a person's decision to take on debt, never a step a gate or an agent takes by itself.
 */
export function acceptAsDebt(findings: readonly Finding[], accepted: readonly AcceptedFinding[], decision: { reason: string; ref?: string }): AcceptedFinding[] {
  const kept = new Map(tighten(findings, accepted).map((entry) => [findingKey(entry), entry]));
  for (const finding of findings) {
    const entry = kept.get(findingKey(finding));
    if (entry && entry.value >= finding.value) continue;
    const debt: AcceptedFinding = { rule: finding.rule, file: finding.file, symbol: finding.symbol, value: finding.value, kind: 'debt', reason: decision.reason, ...(decision.ref ? { ref: decision.ref } : {}) };
    kept.set(findingKey(finding), entry ? { ...entry, value: finding.value, reason: decision.reason, ...(decision.ref ? { ref: decision.ref } : {}) } : debt);
  }
  return [...kept.values()].sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule) || a.symbol.localeCompare(b.symbol));
}
