/**
 * Maintainability findings and the accepted-findings ratchet (docs/engineering/quality-gates.md).
 * A finding is keyed by rule, file and symbol, never by line number, so moving code does not turn
 * accepted debt into a new violation.
 */

export const MAINTAINABILITY_RULES = [
  'function-length',
  'cyclomatic-complexity',
  'nesting-depth',
  'parameter-count',
  'file-length',
  'explicit-any',
  'swallowed-error',
  'unexplained-suppression',
  'untracked-todo',
  'generic-name',
  'import-cycle',
  'duplicate-function',
  'weakened-test',
  'unused-export',
] as const;
export type MaintainabilityRule = (typeof MAINTAINABILITY_RULES)[number];

export interface Finding {
  rule: MaintainabilityRule;
  file: string;
  /** Function path (`Class.method`, `outer.(anonymous 2)`), `(file)` for file-level findings. */
  symbol: string;
  /** The measured value: lines, complexity, depth, parameters, or a count of occurrences. */
  value: number;
  /** The limit the value exceeded; 0 for rules where any occurrence counts. */
  limit: number;
  line: number;
  message: string;
}

export interface Thresholds {
  functionLines: number;
  cyclomaticComplexity: number;
  nestingDepth: number;
  parameters: number;
  fileLines: number;
  /** Shortest function body, in lines, compared for exact duplicates. */
  duplicateMinLines: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  functionLines: 60,
  cyclomaticComplexity: 15,
  nestingDepth: 4,
  parameters: 4,
  fileLines: 500,
  duplicateMinLines: 8,
};

/**
 * Why a finding is allowed to stay.
 * - debt: known, recorded in the baseline, must not get worse; listed in the technical debt register.
 * - exemption: a deliberate design choice, with the reason.
 * - false-positive: the rule misreads the code, with the reason.
 */
export const ACCEPTANCE_KINDS = ['debt', 'exemption', 'false-positive'] as const;
export type AcceptanceKind = (typeof ACCEPTANCE_KINDS)[number];

export interface AcceptedFinding {
  rule: MaintainabilityRule;
  file: string;
  symbol: string;
  /** The value accepted; a higher measured value is a worsening and fails the gate. */
  value: number;
  kind: AcceptanceKind;
  reason?: string;
  /** Technical debt register id or issue, e.g. TD-04 or #12. */
  ref?: string;
}

export interface ThresholdOverride {
  files: string[];
  thresholds: Partial<Thresholds>;
}

export interface MaintainabilityConfig {
  files: string[];
  exclude: string[];
  /** Test files, measured by `weakened-test` and counted for the test totals compared with the base. */
  tests: string[];
  thresholds: Thresholds;
  overrides: ThresholdOverride[];
  /** File and directory names that say nothing about their content. */
  genericNames: string[];
  /** Files whose exports code outside the project imports (package entries, framework files); `unused-export` skips them. */
  entryPoints: string[];
  /**
   * Files whose every change is baseline growth (the CI workflows, code owners, and in Syntra the gate
   * itself): taken from the base revision, so a pull request cannot unprotect what it changes.
   */
  protected: string[];
  accepted: AcceptedFinding[];
}

export const DEFAULT_FILES = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts', '**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'];
export const DEFAULT_EXCLUDE = ['**/*.d.ts', '**/*.min.js', '**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', '**/vendor/**'];
export const DEFAULT_TESTS = ['**/*.test.*', '**/*.spec.*', '**/__tests__/**'];
export const DEFAULT_ENTRY_POINTS = ['**/index.*', '**/main.*', '**/*.config.*', '**/page.*', '**/layout.*', '**/route.*', '**/middleware.*', '**/bin/**'];
export const DEFAULT_PROTECTED = ['.github/workflows/**', '.github/CODEOWNERS'];
export const DEFAULT_GENERIC_NAMES = ['utils', 'util', 'helpers', 'helper', 'misc', 'common', 'shared', 'temp', 'tmp', 'stuff', 'manager', 'managers'];

export const findingKey = (finding: Pick<Finding, 'rule' | 'file' | 'symbol'>): string => `${finding.rule}|${finding.file}|${finding.symbol}`;
