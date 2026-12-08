import { resolve } from 'node:path';
import { runSetup, type SetupOptions, type SetupOutcome } from '../app/setup';
import { checkRepo, discoverWorkspace, eachRepo, installedSetup, rollbackRepo, selectRepos, WORKSPACE_FILE, type RepoOutcome, type WorkspaceRepo } from '../app/workspace';
import { oneOf, single, UsageError, type ParsedArgs } from './args';
import type { CliIO } from './main';
import { adaptersOf, printPlan, STRATEGIES } from './setup-output';

const BIN = 'create-syntra';
const USAGE = `Usage: ${BIN} workspace list|setup|diff|update|doctor|rollback [dir] [--repo <names>]`;

type Status = 'ok' | 'failed' | 'skipped';
interface SummaryLine {
  name: string;
  status: Status;
  note: string;
}
type Base = Omit<SetupOptions, 'root'>;
interface Prepared {
  repo: WorkspaceRepo;
  options: SetupOptions;
  pending: number;
}

const heading = (io: CliIO, repo: WorkspaceRepo) => io.write(`\n== ${repo.name} ==\n`);
const failed = (repo: WorkspaceRepo, error: string): SummaryLine => ({ name: repo.name, status: 'failed', note: error });

function reposOf(args: ParsedArgs, io: CliIO): WorkspaceRepo[] {
  const dir = resolve(io.cwd, args.positionals[1] ?? '.');
  const workspace = discoverWorkspace(dir);
  if (!workspace.repos.length) throw new Error(`No git repository one level down in ${dir}. List them in ${WORKSPACE_FILE}: { "repos": ["api-service", "web-app"] }`);
  io.write(`Workspace ${dir}: ${workspace.repos.length} repositor${workspace.repos.length === 1 ? 'y' : 'ies'} (${workspace.source === 'listed' ? WORKSPACE_FILE : 'git work trees one level down'})\n`);
  return selectRepos(workspace, args.values.get('repo'));
}

/** One line per repository; exit 1 when any failed. */
function printSummary(lines: readonly SummaryLine[], io: CliIO): number {
  io.write('\nSummary:\n');
  const width = Math.max(...lines.map((line) => line.name.length));
  for (const line of lines) io.write(`  ${(line.status === 'failed' ? 'FAILED' : line.status).padEnd(8)} ${line.name.padEnd(width)}  ${line.note}\n`);
  const failures = lines.filter((line) => line.status === 'failed').length;
  io.write(failures ? `${failures} of ${lines.length} repositories failed.\n` : `${lines.length} repositor${lines.length === 1 ? 'y' : 'ies'}, none failed.\n`);
  return failures ? 1 : 0;
}

function setupBase(args: ParsedArgs): Base {
  const adapters = adaptersOf(args);
  const profileId = single(args, 'profile');
  return {
    ...(adapters ? { adapters } : {}),
    ...(profileId ? { profileId } : {}),
    enabledTools: args.values.get('enable-tool') ?? [],
    conflictStrategy: oneOf('strategy', single(args, 'strategy'), STRATEGIES) ?? 'write-new',
  };
}

type Preview = { options: SetupOptions; outcome: SetupOutcome } | null;

function previewLine(outcome: RepoOutcome<Preview>, io: CliIO, withDiffs: boolean, prepared: Prepared[]): SummaryLine | null {
  heading(io, outcome.repo);
  if (!outcome.ok) {
    io.write(`failed: ${outcome.error}\n`);
    return failed(outcome.repo, outcome.error);
  }
  if (!outcome.value) {
    io.write(`Not set up: run ${BIN} workspace setup --repo ${outcome.repo.name} first.\n`);
    return { name: outcome.repo.name, status: 'skipped', note: 'not set up' };
  }
  const pending = printPlan(outcome.value.outcome, io, withDiffs);
  prepared.push({ repo: outcome.repo, options: outcome.value.options, pending });
  return null;
}

async function confirmed(args: ParsedArgs, io: CliIO, pending: number, repos: number): Promise<boolean> {
  if (args.switches.has('yes')) return true;
  if (!io.ask) {
    io.error('\nNot applied: re-run with --yes to apply, or use workspace diff / --dry-run to review.\n');
    return false;
  }
  const answer = await io.ask(`\nApply ${pending} change(s) in ${repos} repositor${repos === 1 ? 'y' : 'ies'}? (y/N): `);
  if (/^y(es)?$/i.test(answer.trim())) return true;
  io.write('Cancelled. Nothing was written.\n');
  return false;
}

function applyAll(prepared: readonly Prepared[]): SummaryLine[] {
  return prepared.map(({ repo, options, pending }) => {
    if (pending === 0) return { name: repo.name, status: 'ok', note: 'already up to date' };
    const [outcome] = eachRepo([repo], () => runSetup(options));
    if (!outcome!.ok) return failed(repo, outcome!.error);
    const applied = outcome!.value.applied;
    return { name: repo.name, status: 'ok', note: applied ? `applied ${applied.transactionId}` : 'already up to date' };
  });
}

/** `setup`, `diff`, `update` on each repository: every plan first, one confirmation, then apply each. */
async function workspaceInstall(args: ParsedArgs, io: CliIO, mode: 'setup' | 'diff' | 'update'): Promise<number> {
  const repos = reposOf(args, io);
  // `update` keeps each repository's own hosts and profile; a repository never set up is skipped.
  const base = mode === 'update' ? installedSetup : (): Base => setupBase(args);
  const previews = eachRepo(repos, (repo): Preview => {
    const own = base(repo);
    if (!own) return null;
    const options = { ...own, root: repo.root };
    return { options, outcome: runSetup({ ...options, dryRun: true }) };
  });
  const prepared: Prepared[] = [];
  const lines = previews.map((outcome) => previewLine(outcome, io, mode === 'diff', prepared)).filter((line): line is SummaryLine => line !== null);
  const pending = prepared.reduce((sum, item) => sum + item.pending, 0);
  const reviewOnly = mode === 'diff' || args.switches.has('dry-run') || pending === 0;
  if (reviewOnly) return printSummary([...lines, ...prepared.map((item) => ({ name: item.repo.name, status: 'ok' as const, note: item.pending ? `${item.pending} change(s) to apply` : 'already up to date' }))], io);
  if (!(await confirmed(args, io, pending, prepared.filter((item) => item.pending > 0).length))) return 1;
  return printSummary([...lines, ...applyAll(prepared)], io);
}

function workspaceDoctor(args: ParsedArgs, io: CliIO): number {
  const lines = eachRepo(reposOf(args, io), checkRepo).map((outcome): SummaryLine => {
    heading(io, outcome.repo);
    if (!outcome.ok) return failed(outcome.repo, outcome.error);
    const report = outcome.value;
    if (report.healthy) io.write(`Healthy: ${report.manifest!.files.length} managed file(s), ${report.manifest!.sections.length} managed section(s).\n`);
    for (const issue of report.issues) io.write(`${issue.code}${issue.path ? ` ${issue.path}` : ''}: ${issue.message}\n`);
    return report.healthy ? { name: outcome.repo.name, status: 'ok', note: 'healthy' } : failed(outcome.repo, `${report.issues.length} issue(s)`);
  });
  return printSummary(lines, io);
}

/** Undo the latest transaction of one repository; with --all, a repository never set up is skipped. */
function rollbackLine(repo: WorkspaceRepo, force: boolean, onlyInstalled: boolean): SummaryLine {
  if (onlyInstalled && !installedSetup(repo)) return { name: repo.name, status: 'skipped', note: 'not set up' };
  const result = rollbackRepo(repo, force);
  const note = `rolled back ${result.transactionId}: restored ${result.restored}, removed ${result.removed}`;
  return { name: repo.name, status: 'ok', note: result.withdrawn.length ? `${note}; pack approval(s) not restored: ${result.withdrawn.join(', ')}` : note };
}

function workspaceRollback(args: ParsedArgs, io: CliIO): number {
  const named = Boolean(args.values.get('repo')?.length);
  if (!named && !args.switches.has('all')) throw new UsageError('workspace rollback undoes the latest change of each chosen repository: name them with --repo <names>, or pass --all');
  const outcomes = eachRepo(reposOf(args, io), (repo) => rollbackLine(repo, args.switches.has('force'), !named));
  return printSummary(outcomes.map((outcome) => (outcome.ok ? outcome.value : failed(outcome.repo, outcome.error))), io);
}

function workspaceList(args: ParsedArgs, io: CliIO): number {
  for (const repo of reposOf(args, io)) io.write(`  ${repo.name}  ${installedSetup(repo) ? 'set up' : 'not set up'}\n`);
  return 0;
}

const ACTIONS: Record<string, (args: ParsedArgs, io: CliIO) => number | Promise<number>> = {
  list: workspaceList,
  setup: (args, io) => workspaceInstall(args, io, 'setup'),
  diff: (args, io) => workspaceInstall(args, io, 'diff'),
  update: (args, io) => workspaceInstall(args, io, 'update'),
  doctor: workspaceDoctor,
  rollback: workspaceRollback,
};

/** `workspace <action> [dir]`: one command on every git repository of a folder, each kept independent. */
export async function commandWorkspace(args: ParsedArgs, io: CliIO): Promise<number> {
  const action = args.positionals[0];
  if (!action || !Object.hasOwn(ACTIONS, action)) throw new UsageError(USAGE);
  return ACTIONS[action]!(args, io);
}
