import { acceptBaseline, approveGrowth, describeFindings, describeGrowth, maintainabilityReport, summaryLine, tightenBaseline, type BaselineChange, type MaintainabilityAnalysis } from '../app/maintainability';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AnalysisOptions } from '../quality/maintainability-gate';
import { single, UsageError, type ParsedArgs } from './args';

interface IO {
  write: (text: string) => void;
}

export const MAINTAINABILITY_USAGE =
  'foundation maintainability [--base <git-ref> [--candidate <commit>] [--repository host/owner/name] [--trust-root <allowed_signers>]] [--tighten | --accept --reason "why" [--ref TD-n] | --approve --base <git-ref> --by <principal> --key <ssh-key> --reason "why"] [--json] [--project dir]';

/** Exit codes as for `gates run`: 0 pass, 1 fail, 2 not verified. */
function exitCodeOf(analysis: MaintainabilityAnalysis): number {
  if (analysis.state === 'not-measured') return 2;
  return analysis.passed ? 0 : 1;
}

function writeReport(io: IO, analysis: Extract<MaintainabilityAnalysis, { state: 'measured' }>): void {
  for (const line of [...describeFindings(analysis.ratchet, ['new', 'worsened']), ...describeGrowth(analysis.growth)]) io.write(`${line}\n`);
  for (const item of analysis.ratchet.improved) io.write(`improved: ${item.accepted.file} ${item.accepted.symbol} [${item.accepted.rule}] ${item.accepted.value} → ${item.value ?? 'resolved'}\n`);
  io.write(`${analysis.passed ? 'PASS' : 'FAIL'}: ${summaryLine(analysis)}\n`);
  if (!analysis.configFound) io.write('No .syntra/maintainability.json: every finding is new. To adopt the gate on existing code, record them as debt with --accept --reason "…".\n');
  if (analysis.ratchet.improved.length) io.write('Some accepted findings improved: run with --tighten to lock in the gain.\n');
  if (analysis.growth && !analysis.growth.verdict.approved) io.write(`A maintainer who agrees signs it from their own terminal: foundation maintainability --approve --base ${analysis.growth.base} --by <principal> --key <ssh-key> --reason "why", then commits the approval file alone\n`);
}

function report(io: IO, root: string, options: { asJson: boolean } & AnalysisOptions): number {
  const { asJson: _asJson, ...analysisOptions } = options;
  const analysis = maintainabilityReport(root, analysisOptions);
  if (options.asJson) io.write(`${JSON.stringify(analysis, null, 2)}\n`);
  else if (analysis.state === 'not-measured') io.write(`NOT_VERIFIED: ${analysis.reason}\n`);
  else writeReport(io, analysis);
  return exitCodeOf(analysis);
}

function printChange(io: IO, change: BaselineChange, asJson: boolean): number {
  if (asJson) io.write(`${JSON.stringify(change.state === 'written' ? { state: change.state, path: change.path, before: change.before, after: change.after } : change, null, 2)}\n`);
  else if (change.state === 'refused') io.write(`Refused: ${change.reason}\n`);
  else if (change.state === 'signed') io.write(`Signed ${change.path} (${change.payload.kind} approval of ${change.payload.items} change(s) in ${change.payload.candidate.slice(0, 12)} against ${change.payload.base.slice(0, 12)}). Commit this file alone: any other change after the approved commit voids it.\n`);
  else io.write(`Wrote ${change.path}: ${change.before} → ${change.after} entries. Review the diff before committing it.\n`);
  return change.state === 'refused' ? 1 : 0;
}

const reasonOf = (args: ParsedArgs) => (args.values.get('reason') ?? []).join(', ');

function changeBaseline(args: ParsedArgs, root: string, action: 'tighten' | 'accept' | 'approve'): BaselineChange {
  if (action === 'tighten') return tightenBaseline(root);
  if (action === 'accept') {
    const ref = single(args, 'ref');
    return acceptBaseline(root, { reason: reasonOf(args), ...(ref ? { ref } : {}) });
  }
  const base = single(args, 'base');
  if (!base) return { state: 'refused', reason: 'approving needs --base: the revision the growth is measured against' };
  const repository = single(args, 'repository');
  return approveGrowth(root, { base, by: single(args, 'by') ?? '', key: single(args, 'key') ?? '', reason: reasonOf(args), ...(repository ? { repository } : {}) });
}

/** `--base`, `--candidate`, `--repository` and `--trust-root` (a file of allowed signers) for a report. */
function analysisOptions(args: ParsedArgs, root: string): AnalysisOptions {
  const [base, candidate, repository, trustRoot] = (['base', 'candidate', 'repository', 'trust-root'] as const).map((name) => single(args, name));
  if ((candidate || trustRoot) && !base) throw new UsageError(`Usage: ${MAINTAINABILITY_USAGE} (--candidate and --trust-root go with --base)`);
  const trustRootText = trustRoot ? readTrustRoot(resolve(root, trustRoot)) : undefined;
  return { ...(base ? { base } : {}), ...(candidate ? { candidate } : {}), ...(repository ? { repository } : {}), ...(trustRootText !== undefined ? { trustRoot: trustRootText } : {}) };
}

function readTrustRoot(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new UsageError(`Cannot read --trust-root ${path}: ${(error as Error).message}`);
  }
}

/** `foundation maintainability`: report against the accepted findings, tighten them, accept debt or approve growth. */
export function commandMaintainability(args: ParsedArgs, io: IO, root: string): number {
  const asJson = args.switches.has('json');
  const actions = (['tighten', 'accept', 'approve'] as const).filter((action) => args.switches.has(action));
  if (actions.length > 1) throw new UsageError(`Usage: ${MAINTAINABILITY_USAGE} (--${actions.join(' and --')} do not go together)`);
  const [action] = actions;
  if (action) return printChange(io, changeBaseline(args, root, action), asJson);
  return report(io, root, { asJson, ...analysisOptions(args, root) });
}
