import { createHash } from 'node:crypto';
import { signerGrowth, type SignerEntry } from './approval';
import { findingKey, type AcceptedFinding, type MaintainabilityConfig, type ThresholdOverride, type Thresholds } from './model';

/**
 * Baseline growth: every way the current revision asks less of the code than the base revision did.
 * The gate fails on growth that no approval in the current settings covers (docs/engineering/quality-gates.md).
 */
export interface BaselineSnapshot {
  config: MaintainabilityConfig;
  /** Test cases and assertions over the test files. */
  tests: { cases: number; assertions: number };
  /** Source files that the `files` globs match but an `exclude` glob removes from measurement. */
  excludedSources: number;
  /** Keys in `.syntra/allowed_signers`. */
  signers: SignerEntry[];
  /** `sha256:<hex>` of each file the `protected` globs match (the gate, its workflow, its owners). */
  protectedFiles: Record<string, string>;
}

const describeOverride = (override: ThresholdOverride) => JSON.stringify({ files: [...override.files].sort(), thresholds: override.thresholds });

function acceptedGrowth(base: readonly AcceptedFinding[], current: readonly AcceptedFinding[]): string[] {
  const before = new Map(base.map((entry) => [findingKey(entry), entry]));
  return current.flatMap((entry) => {
    const key = findingKey(entry);
    const previous = before.get(key);
    if (!previous) return [`accepted ${key} = ${entry.value} as ${entry.kind}`];
    const changes: string[] = [];
    if (entry.value > previous.value) changes.push(`raised ${key} ${previous.value} → ${entry.value}`);
    if (entry.kind !== previous.kind) changes.push(`reclassified ${key} ${previous.kind} → ${entry.kind}`);
    return changes;
  });
}

function settingsGrowth(base: MaintainabilityConfig, current: MaintainabilityConfig): string[] {
  const removed = (name: string, before: readonly string[], after: readonly string[]) => before.filter((item) => !after.includes(item)).map((item) => `${name} removed ${item}`);
  const added = (name: string, before: readonly string[], after: readonly string[]) => after.filter((item) => !before.includes(item)).map((item) => `${name} added ${item}`);
  const baseOverrides = new Set(base.overrides.map(describeOverride));
  return [
    ...(Object.keys(current.thresholds) as Array<keyof Thresholds>).filter((key) => current.thresholds[key] > base.thresholds[key]).map((key) => `threshold ${key} ${base.thresholds[key]} → ${current.thresholds[key]}`),
    ...current.overrides.map(describeOverride).filter((override) => !baseOverrides.has(override)).map((override) => `override added ${override}`),
    ...removed('files', base.files, current.files),
    ...added('exclude', base.exclude, current.exclude),
    ...removed('tests', base.tests, current.tests),
    ...removed('genericNames', base.genericNames, current.genericNames),
    ...added('entryPoints', base.entryPoints, current.entryPoints),
    ...removed('protected', base.protected, current.protected),
  ];
}

function measuredGrowth(base: BaselineSnapshot, current: BaselineSnapshot): string[] {
  return [
    current.tests.cases < base.tests.cases ? `test cases ${base.tests.cases} → ${current.tests.cases}` : null,
    current.tests.assertions < base.tests.assertions ? `test assertions ${base.tests.assertions} → ${current.tests.assertions}` : null,
    current.excludedSources > base.excludedSources ? `excluded sources ${base.excludedSources} → ${current.excludedSources}` : null,
  ].filter((item): item is string => item !== null);
}

/** A protected file added, changed or deleted: the change itself needs an approval, whatever it does. */
function protectedGrowth(base: Record<string, string>, current: Record<string, string>): string[] {
  return [...new Set([...Object.keys(base), ...Object.keys(current)])]
    .filter((path) => base[path] !== current[path])
    .map((path) => `protected ${path} ${base[path]?.slice(0, 19) ?? 'absent'} → ${current[path]?.slice(0, 19) ?? 'deleted'}`);
}

/**
 * Sorted, one line per change. Each line includes the new value, so approving a raise to 85 does not
 * cover a later raise to 90.
 */
export function baselineGrowth(base: BaselineSnapshot, current: BaselineSnapshot): string[] {
  return [
    ...new Set([
      ...acceptedGrowth(base.config.accepted, current.config.accepted),
      ...settingsGrowth(base.config, current.config),
      ...measuredGrowth(base, current),
      ...signerGrowth(base.signers, current.signers),
      ...protectedGrowth(base.protectedFiles, current.protectedFiles),
    ]),
  ].sort();
}

/** `sha256:` of the growth lines joined by newlines: what an approval is bound to. */
export const growthDigest = (growth: readonly string[]): string => `sha256:${createHash('sha256').update(growth.join('\n')).digest('hex')}`;
