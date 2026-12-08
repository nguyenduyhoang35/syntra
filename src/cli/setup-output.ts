import type { SetupOptions, SetupOutcome } from '../app/setup';
import { ADAPTER_IDS, type AdapterId } from '../registry';
import { oneOf, type ParsedArgs } from './args';

type ConflictStrategy = NonNullable<SetupOptions['conflictStrategy']>;
type PlannedChange = SetupOutcome['plan']['changes'][number];

/** What `setup`, `diff`, `update` and their workspace forms share: options and the printed plan. */
export const STRATEGIES: readonly ConflictStrategy[] = ['write-new', 'skip', 'backup-overwrite'];

interface Output {
  write: (text: string) => void;
}

export function adaptersOf(args: ParsedArgs): AdapterId[] | undefined {
  return args.values.get('adapter')?.map((id) => oneOf('adapter', id, ADAPTER_IDS)!);
}

function changeNote(change: PlannedChange): string {
  if (change.target !== change.path) return `  ← conflict: ${change.reason}`;
  if (change.action === 'skip') return `  (${change.reason})`;
  return '';
}

/** Prints the stack, the hosts and every pending change; returns how many changes are pending. */
export function printPlan(outcome: SetupOutcome, io: Output, withDiffs: boolean): number {
  const pending = outcome.plan.changes.filter((change) => change.action !== 'unchanged');
  io.write(`Project: ${outcome.project.languages.join(', ') || 'unknown stack'}${outcome.project.frameworks.length ? ` (${outcome.project.frameworks.join(', ')})` : ''}\n`);
  io.write(`Adapters: ${outcome.adapters.join(', ')} · profile ${outcome.plan.meta.profile}\n`);
  for (const change of pending) {
    const note = changeNote(change);
    io.write(`  ${change.action.padEnd(9)} ${change.target}${note}\n`);
    if (withDiffs && change.diff) io.write(`${change.diff}\n`);
  }
  const unchanged = outcome.plan.changes.length - pending.length;
  io.write(`${pending.length} change(s), ${unchanged} unchanged.\n`);
  for (const diagnostic of outcome.diagnostics) io.write(`warning ${diagnostic.code}: ${diagnostic.message}\n`);
  return pending.length;
}
