import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { approveFindingsGrowth, describeFindingChanges, describeFindingsGrowth, findingsReport, findingsSummary, writeFindingsBaseline, type FindingsAnalysis, type FindingsBaselineChange } from '../app/findings';
import { single, UsageError, type ParsedArgs } from './args';

interface IO {
  cwd: string;
  write: (text: string) => void;
}

export const FINDINGS_USAGE =
  'gates findings check|baseline|approve [dir] [--base <git-ref>] [--repository host/owner/name] [--trust-root <allowed_signers>] [--by <principal> --key <ssh-key> --reason "why"] [--json] [--project dir]';

const reasonOf = (args: ParsedArgs) => (args.values.get('reason') ?? []).join(', ');

function readTrustRoot(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new UsageError(`Cannot read --trust-root ${path}: ${(error as Error).message}`);
  }
}

function writeReport(io: IO, analysis: Extract<FindingsAnalysis, { state: 'measured' }>): void {
  for (const line of [...describeFindingChanges(analysis.comparison), ...describeFindingsGrowth(analysis.growth)]) io.write(`${line}\n`);
  io.write(`${analysis.passed ? 'PASS' : 'FAIL'}: ${findingsSummary(analysis)}\n`);
  if (!analysis.baselineFound) io.write('No .syntra/findings-baseline.json: every finding is new. To adopt the gate on existing code, run gates findings baseline and commit the file.\n');
  if (analysis.comparison.fixed.length) io.write('Some accepted findings are fixed: run gates findings baseline to drop them.\n');
  if (analysis.growth && !analysis.growth.verdict.approved) io.write(`A maintainer who agrees signs it from their own terminal: gates findings approve --base ${analysis.growth.base} --by <principal> --key <ssh-key> --reason "why", then commits the approval file alone\n`);
}

/** Exit codes as for `gates run`: 0 pass, 1 fail, 2 not verified. */
function check(args: ParsedArgs, io: IO, root: string): number {
  const [base, repository, trustRoot] = (['base', 'repository', 'trust-root'] as const).map((name) => single(args, name));
  if (trustRoot && !base) throw new UsageError(`Usage: ${FINDINGS_USAGE} (--trust-root goes with --base)`);
  const trustRootText = trustRoot ? readTrustRoot(resolve(root, trustRoot)) : undefined;
  const analysis = findingsReport(root, { ...(base ? { base } : {}), ...(repository ? { repository } : {}), ...(trustRootText !== undefined ? { trustRoot: trustRootText } : {}) });
  if (args.switches.has('json')) io.write(`${JSON.stringify(analysis, null, 2)}\n`);
  else if (analysis.state === 'not-measured') io.write(`NOT_VERIFIED: ${analysis.reason}\n`);
  else writeReport(io, analysis);
  if (analysis.state === 'not-measured') return 2;
  return analysis.passed ? 0 : 1;
}

function printChange(io: IO, change: FindingsBaselineChange, asJson: boolean): number {
  if (asJson) io.write(`${JSON.stringify(change, null, 2)}\n`);
  else if (change.state === 'refused') io.write(`Refused: ${change.reason}\n`);
  else if (change.state === 'signed') io.write(`Signed ${change.path} (${change.payload.kind} approval of ${change.payload.items} change(s) in ${change.payload.candidate.slice(0, 12)} against ${change.payload.base.slice(0, 12)}). Commit this file alone: any other change after the approved commit voids it.\n`);
  else io.write(`Wrote ${change.path}: ${change.before} → ${change.after} findings (${change.added} added, ${change.removed} removed). Review the diff before committing it.\n`);
  return change.state === 'refused' ? 1 : 0;
}

function approve(args: ParsedArgs, root: string): FindingsBaselineChange {
  const base = single(args, 'base');
  if (!base) return { state: 'refused', reason: 'approving needs --base: the revision the growth is measured against' };
  const repository = single(args, 'repository');
  return approveFindingsGrowth(root, { base, by: single(args, 'by') ?? '', key: single(args, 'key') ?? '', reason: reasonOf(args), ...(repository ? { repository } : {}) });
}

/** `gates findings`: report external findings against the baseline, refresh the baseline, or approve its growth. */
export function commandFindings(args: ParsedArgs, io: IO): number {
  const [, action, dir] = args.positionals;
  const root = resolve(io.cwd, single(args, 'project') ?? dir ?? '.');
  const asJson = args.switches.has('json');
  if (action === 'check') return check(args, io, root);
  if (action === 'baseline') return printChange(io, writeFindingsBaseline(root), asJson);
  if (action === 'approve') return printChange(io, approve(args, root), asJson);
  throw new UsageError(`Usage: ${FINDINGS_USAGE}`);
}
