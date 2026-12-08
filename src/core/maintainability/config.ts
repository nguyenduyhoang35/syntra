import {
  ACCEPTANCE_KINDS,
  DEFAULT_EXCLUDE,
  DEFAULT_FILES,
  DEFAULT_ENTRY_POINTS,
  DEFAULT_GENERIC_NAMES,
  DEFAULT_PROTECTED,
  DEFAULT_TESTS,
  DEFAULT_THRESHOLDS,
  MAINTAINABILITY_RULES,
  type AcceptedFinding,
  type MaintainabilityConfig,
  type ThresholdOverride,
  type Thresholds,
} from './model';

/** Where a project keeps its maintainability settings and accepted findings. */
export const MAINTAINABILITY_CONFIG_PATH = '.syntra/maintainability.json';

export const defaultMaintainabilityConfig = (): MaintainabilityConfig => ({
  files: [...DEFAULT_FILES],
  exclude: [...DEFAULT_EXCLUDE],
  tests: [...DEFAULT_TESTS],
  thresholds: { ...DEFAULT_THRESHOLDS },
  overrides: [],
  genericNames: [...DEFAULT_GENERIC_NAMES],
  entryPoints: [...DEFAULT_ENTRY_POINTS],
  protected: [...DEFAULT_PROTECTED],
  accepted: [],
});

// A whole reason in angle brackets is a template slot left unfilled, e.g. "<what you reviewed>".
const PLACEHOLDER_REASON = /^(n\/?a|none|no reason|todo|tbd|temp|later|fix later|wip|ok|okay|because|needed|required|legacy|<[^>]*>|\W*)$/i;
const MIN_REASON_WORDS = 3;

/** Why a reason does not explain a decision (a placeholder or under three words), or null when it does. */
export function reasonProblem(reason: string | undefined): string | null {
  const text = (reason ?? '').trim();
  if (!text) return 'a reason is required';
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]{2,}/u.test(word));
  if (PLACEHOLDER_REASON.test(text) || words.length < MIN_REASON_WORDS) return `the reason "${text}" does not say why; write at least ${MIN_REASON_WORDS} words`;
  return null;
}

export type ConfigParse = { ok: true; config: MaintainabilityConfig } | { ok: false; errors: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');
const THRESHOLD_KEYS = Object.keys(DEFAULT_THRESHOLDS) as Array<keyof Thresholds>;

function parseThresholds(value: unknown, where: string, errors: string[]): Partial<Thresholds> {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    errors.push(`${where} must be an object`);
    return {};
  }
  const parsed: Partial<Thresholds> = {};
  for (const [key, limit] of Object.entries(value)) {
    if (!(THRESHOLD_KEYS as string[]).includes(key)) errors.push(`${where}.${key} is not a threshold (${THRESHOLD_KEYS.join(', ')})`);
    else if (!Number.isInteger(limit) || (limit as number) < 1) errors.push(`${where}.${key} must be a positive integer`);
    else parsed[key as keyof Thresholds] = limit as number;
  }
  return parsed;
}

function parseOverrides(value: unknown, errors: string[]): ThresholdOverride[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push('overrides must be a list');
    return [];
  }
  return value.flatMap((override, index) => {
    if (!isRecord(override) || !isStringList(override.files) || override.files.length === 0) {
      errors.push(`overrides[${index}] needs files (a list of globs) and thresholds`);
      return [];
    }
    return [{ files: override.files, thresholds: parseThresholds(override.thresholds, `overrides[${index}].thresholds`, errors) }];
  });
}

function parseAccepted(value: unknown, errors: string[]): AcceptedFinding[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push('accepted must be a list');
    return [];
  }
  return value.flatMap((entry, index) => {
    const where = `accepted[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${where} must be an object`);
      return [];
    }
    const problems = [
      (MAINTAINABILITY_RULES as readonly unknown[]).includes(entry.rule) ? null : `rule must be one of ${MAINTAINABILITY_RULES.join(', ')}`,
      typeof entry.file === 'string' && entry.file ? null : 'file is required',
      typeof entry.symbol === 'string' && entry.symbol ? null : 'symbol is required',
      typeof entry.value === 'number' && entry.value >= 0 ? null : 'value must be a number',
      (ACCEPTANCE_KINDS as readonly unknown[]).includes(entry.kind) ? null : `kind must be one of ${ACCEPTANCE_KINDS.join(', ')}`,
      typeof entry.reason === 'string' || entry.reason === undefined ? reasonProblem(entry.reason) : 'reason must be text',
    ].filter((problem): problem is string => problem !== null);
    if (problems.length) {
      errors.push(`${where}: ${problems.join('; ')}`);
      return [];
    }
    return [entry as unknown as AcceptedFinding];
  });
}

/** Keys of an earlier format: approvals by name proved nothing about who gave them. */
const RETIRED_KEYS: Record<string, string> = {
  approvers: `approvers moved to .syntra/allowed_signers (SSH public keys)`,
  approvals: `approvals moved to signed files in .syntra/approvals/ (foundation maintainability --approve --key)`,
};

/** Reads the settings file; anything missing takes the default. Invalid content is an error, never ignored. */
export function parseMaintainabilityConfig(text: string | null): ConfigParse {
  const config = defaultMaintainabilityConfig();
  if (text === null) return { ok: true, config };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`${MAINTAINABILITY_CONFIG_PATH} is not valid JSON: ${(error as Error).message}`] };
  }
  if (!isRecord(raw)) return { ok: false, errors: [`${MAINTAINABILITY_CONFIG_PATH} must hold a JSON object`] };
  const errors: string[] = [];
  for (const [key, message] of Object.entries(RETIRED_KEYS)) if (raw[key] !== undefined) errors.push(message);
  for (const key of ['files', 'exclude', 'tests', 'genericNames', 'entryPoints', 'protected'] as const) {
    if (raw[key] === undefined) continue;
    if (isStringList(raw[key])) config[key] = raw[key];
    else errors.push(`${key} must be a list of strings`);
  }
  config.thresholds = { ...config.thresholds, ...parseThresholds(raw.thresholds, 'thresholds', errors) };
  config.overrides = parseOverrides(raw.overrides, errors);
  config.accepted = parseAccepted(raw.accepted, errors);
  return errors.length ? { ok: false, errors } : { ok: true, config };
}

/** The settings file content: the project's own settings with the accepted list replaced. */
export function serializeMaintainabilityConfig(config: MaintainabilityConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}
