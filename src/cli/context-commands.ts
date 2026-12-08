import { resolve } from 'node:path';
import { buildContextPack, contextImpact } from '../app/context/intel';
import { builtinGraph, writeSymbolIndex } from '../app/context/graph';
import { appendJournal, readJournal } from '../app/context/journal';
import { listOutputs, outputLines, purgeOutputs, runAndStore, searchOutputs } from '../app/context/outputs';
import { contextProviders } from '../app/context/providers';
import { changedFiles } from '../app/impact';
import { REPO_INDEX, refreshRepoIndex, writeRepoIndex } from '../app/repo-index';
import { teamRole } from '../core/team';
import { single, UsageError, type ParsedArgs } from './args';

interface IO {
  cwd: string;
  write: (text: string) => void;
}

export const CONTEXT_USAGE = [
  'context status | context index [--full]',
  'context impact <file...> [--since ref] | context symbols <name>',
  'context pack --task "<text>" [--files a,b] [--query "<words>"] [--spec <id> <task>] [--role <team role>] [--budget bytes] [--include-stale]',
  'context run [--intent "<words>"] [--timeout seconds] -- <command>',
  'context search <words...> | context show <output-id> [--lines a-b] | context list | context purge --id <id> | --older-than <days> | --all',
  'context note "<text>" [--blocker] | context journal [--limit n]',
  '(--json, --project dir)',
].join('\n  ');

const json = (io: IO, value: unknown) => io.write(`${JSON.stringify(value, null, 2)}\n`);

function positiveInteger(args: ParsedArgs, name: string, fallback: number, max: number): number {
  const raw = single(args, name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new UsageError(`--${name} must be a whole number from 1 to ${max}`);
  return value;
}

function lineRange(raw: string | undefined): { from: number; to?: number } {
  if (!raw) return { from: 1 };
  const match = /^(\d+)(?:-(\d+))?$/.exec(raw);
  if (!match) throw new UsageError('--lines takes a line or a range, such as 40 or 40-80');
  return { from: Number(match[1]), ...(match[2] ? { to: Number(match[2]) } : {}) };
}

const SAFE_ARGUMENT = /^[\w@%+=:,./-]+$/;

/**
 * One argument after `--` is a shell command line (`context run -- "npm test | tail"`); several are
 * one command whose arguments are kept as given, quoted for the shell that runs them.
 */
export function commandLine(argv: readonly string[], platform = process.platform): string {
  if (argv.length === 1) return argv[0]!;
  const quote = (value: string) => {
    if (SAFE_ARGUMENT.test(value)) return value;
    return platform === 'win32' ? `"${value.replace(/"/g, '""')}"` : `'${value.replace(/'/g, `'\\''`)}'`;
  };
  return argv.map(quote).join(' ');
}

interface ActionContext {
  io: IO;
  args: ParsedArgs;
  root: string;
  asJson: boolean;
  /** The positionals after the action. */
  rest: string[];
}

function status({ io, root, asJson }: ActionContext): number {
  const providers = contextProviders(root);
  const { outputs, problems } = listOutputs(root);
  const { events, unreadable } = readJournal(root, 1_000_000);
  const summary = { providers, outputs: { count: outputs.length, bytes: outputs.reduce((sum, output) => sum + output.bytes, 0) }, journal: { events: events.length, unreadable }, problems };
  if (asJson) return (json(io, summary), 0);
  for (const provider of providers) io.write(`${provider.available ? 'available    ' : 'not available'} ${provider.id} (${provider.kind}, ${provider.origin}): ${provider.detail}\n`);
  io.write(`Stored outputs: ${summary.outputs.count} (${summary.outputs.bytes} bytes). Journal: ${events.length} event(s)${unreadable ? `, ${unreadable} unreadable line(s)` : ''}.\n`);
  for (const problem of problems) io.write(`problem: ${problem}\n`);
  return 0;
}

/** Whether a rebuild from nothing gives the same file hashes as the incremental index. */
function rebuildMatches(root: string, index: ReturnType<typeof refreshRepoIndex>['index']): boolean {
  const hashes = (files: typeof index.files) => JSON.stringify(Object.fromEntries(Object.entries(files).map(([path, file]) => [path, file.sha256])));
  return hashes(refreshRepoIndex(root, null).index.files) === hashes(index.files);
}

function indexRepository({ io, args, root, asJson }: ActionContext): number {
  const changes = writeRepoIndex(root);
  const { index } = refreshRepoIndex(root);
  const symbols = writeSymbolIndex(root, index);
  const report: Record<string, unknown> = { imports: changes, symbols: { read: symbols.read, reused: symbols.reused, rebuilt: symbols.rebuilt, count: symbols.symbols.length } };
  if (args.switches.has('full')) report.consistent = rebuildMatches(root, index);
  if (asJson) return (json(io, report), report.consistent === false ? 1 : 0);
  io.write(`Indexed into ${REPO_INDEX}: ${changes.sources} source file(s), ${changes.parsed} read, ${changes.reused} unchanged; ${symbols.symbols.length} symbol(s), ${symbols.read} file(s) read for symbols, ${symbols.reused} unchanged${symbols.rebuilt ? ' (no symbol cache: everything read)' : ''}.\n`);
  if ('consistent' in report) io.write(report.consistent ? 'A full rebuild gives the same index.\n' : 'A full rebuild gives a DIFFERENT index: report it, and use the full one (delete the index directory).\n');
  return report.consistent === false ? 1 : 0;
}

const DEPENDENTS_SHOWN = 25;

function printImpact(io: IO, impact: ReturnType<typeof contextImpact>): void {
  const { coverage } = impact.provider;
  const dependents = impact.dependents.slice(0, DEPENDENTS_SHOWN).map((file) => `${file.path}${file.distance > 1 ? ` (${file.distance})` : ''}`);
  const more = impact.dependents.length > DEPENDENTS_SHOWN ? `, … ${impact.dependents.length - DEPENDENTS_SHOWN} more (--json lists all)` : '';
  io.write(`Impact of ${impact.files.length} file(s), risk ${impact.risk.toUpperCase()} (graph: ${impact.provider.id}; ${coverage.files} source file(s), ${coverage.languages.join('/')}; edges: ${coverage.edgeKinds.join(', ')})\n`);
  io.write(`Used by (${impact.dependents.length}): ${dependents.join(', ') || 'nothing in the project'}${more}\n`);
  io.write(`Tests to run (${impact.tests.length}): ${impact.tests.map((test) => `${test.path}${test.via === 'name' ? ' (by name only)' : ''}`).join(', ') || 'none found'}\n`);
  for (const symbol of impact.symbols.filter((item) => item.users.length)) io.write(`  ${symbol.kind} ${symbol.name}: used in ${symbol.users.map((user) => `${user.path}:${user.lines.join(',')}`).join('; ')} (inferred)\n`);
  if (impact.modules.length) io.write(`Modules reached: ${impact.modules.join(', ')}\n`);
  for (const reason of impact.riskReasons) io.write(`Risk: ${reason}\n`);
  for (const decision of impact.decisions) io.write(`Decision ${decision.id} v${decision.version}: ${decision.text}\n`);
  for (const convention of impact.conventions) io.write(`${convention.kind} ${convention.id} v${convention.version}: ${convention.text}\n`);
  for (const item of impact.memoryExcluded) io.write(`Memory ${item.id} not used (${item.trust}): ${item.detail}\n`);
  for (const warning of impact.warnings) io.write(`Warning: ${warning}\n`);
}

function impactOf({ io, args, root, asJson, rest }: ActionContext): number {
  const files = rest.length ? rest : changedFiles(root, single(args, 'since'));
  if (files.length === 0) throw new UsageError('No changed files: name them, or use --since <ref>');
  const impact = contextImpact(root, files);
  if (asJson) return (json(io, impact), 0);
  printImpact(io, impact);
  return 0;
}

const SYMBOLS_SHOWN = 50;

function findSymbols({ io, root, asJson, rest }: ActionContext): number {
  if (rest.length !== 1) throw new UsageError(`Usage:\n  ${CONTEXT_USAGE}`);
  const wanted = rest[0]!.toLowerCase();
  const found = builtinGraph(root).snapshot.symbols.filter((symbol) => symbol.name.toLowerCase() === wanted || symbol.name.toLowerCase().includes(wanted)).slice(0, SYMBOLS_SHOWN);
  if (asJson) return (json(io, found), 0);
  for (const symbol of found) io.write(`${symbol.file}:${symbol.line} ${symbol.kind} ${symbol.name}${symbol.exported ? ' (exported)' : ''}\n`);
  if (!found.length) io.write('No declaration found (symbols are top-level declarations read by pattern).\n');
  return 0;
}

const MAX_PACK_BYTES = 1024 * 1024;

function packRequest({ args, rest }: ActionContext): Parameters<typeof buildContextPack>[1] {
  const task = single(args, 'task');
  if (!task) throw new UsageError('context pack needs --task "<what the task is>"');
  const spec = single(args, 'spec');
  const role = single(args, 'role');
  const query = single(args, 'query');
  if (role && !teamRole(role)) throw new UsageError(`unknown role "${role}"; see team list`);
  if (spec && rest.length !== 1) throw new UsageError('--spec <id> needs the task id after it: context pack --task "…" --spec <id> <task>');
  return {
    task,
    files: args.values.get('files') ?? [],
    ...(query ? { query } : {}),
    ...(spec ? { spec: { id: spec, task: rest[0]! } } : {}),
    ...(role ? { role } : {}),
    ...(single(args, 'budget') ? { budgetBytes: positiveInteger(args, 'budget', 0, MAX_PACK_BYTES) } : {}),
    includeStale: args.switches.has('include-stale'),
  };
}

function printPack(io: IO, pack: ReturnType<typeof buildContextPack>): void {
  io.write(`Context for: ${pack.task}\n${pack.bytes} of ${pack.budgetBytes} bytes, ${pack.items.length} item(s), ${pack.dropped.length} left out.\n`);
  let category = '';
  for (const item of pack.items) {
    if (item.category !== category) io.write(`\n## ${(category = item.category)}\n`);
    io.write(`- [${item.quality.confidence}] ${item.id}: ${item.text.replace(/\n/g, '\n    ')}${item.retrieve && !item.complete ? `  (more: ${item.retrieve})` : ''}\n`);
  }
  if (pack.dropped.length) io.write(`\nLeft out: ${pack.dropped.map((item) => `${item.id} (${item.reason}${item.retrieve ? `; ${item.retrieve}` : ''})`).join(', ')}\n`);
  for (const warning of pack.warnings) io.write(`Warning: ${warning}\n`);
}

function pack(context: ActionContext): number {
  const built = buildContextPack(context.root, packRequest(context));
  if (context.asJson) return (json(context.io, built), 0);
  printPack(context.io, built);
  return 0;
}

async function runCommand({ io, args, root, asJson }: ActionContext): Promise<number> {
  const command = commandLine(args.rest ?? []);
  if (!command.trim()) throw new UsageError('context run needs the command after --: context run -- npm test');
  const timeoutMs = positiveInteger(args, 'timeout', 600, 3600) * 1000;
  const { summary, evicted } = await runAndStore(root, command, { intent: single(args, 'intent') ?? null, timeoutMs });
  if (asJson) return (json(io, { ...summary, evicted }), summary.exitCode ?? 1);
  io.write(`${summary.label}\nexit ${summary.exitCode ?? 'none'}${summary.interrupted ? ` (${summary.interrupted})` : ''}; ${summary.bytes} bytes, ${summary.lines} lines stored as ${summary.id}${summary.truncated ? ' (cut at the capture limit)' : ''}${summary.redactions ? `; ${summary.redactions} value(s) redacted` : ''}\n${summary.text}\n`);
  io.write(`More: context search <words> · context show ${summary.id} --lines a-b\n`);
  if (evicted.length) io.write(`Removed the oldest output(s) to stay under the size limit: ${evicted.join(', ')}\n`);
  return summary.exitCode ?? 1;
}

function search({ io, args, root, asJson, rest }: ActionContext): number {
  if (!rest.length) throw new UsageError('context search needs words to look for');
  const query = rest.join(' ');
  const { hits, problems } = searchOutputs(root, query, { limit: positiveInteger(args, 'limit', 5, 50) });
  appendJournal(root, { kind: 'search', query: query.slice(0, 200), hits: hits.length });
  if (asJson) return (json(io, { hits, problems }), 0);
  for (const hit of hits) io.write(`${hit.doc} lines ${hit.line}-${hit.line + hit.lines - 1} (${hit.label}), score ${hit.score.toFixed(2)}\n${hit.excerpt}\n\n`);
  if (!hits.length) io.write('Nothing found in the stored outputs.\n');
  for (const problem of problems) io.write(`problem: ${problem}\n`);
  return 0;
}

function show({ io, args, root, asJson, rest }: ActionContext): number {
  if (rest.length !== 1) throw new UsageError('context show needs one output id');
  const { from, to } = lineRange(single(args, 'lines'));
  const { meta, text } = outputLines(root, rest[0]!, from, to);
  if (asJson) return (json(io, { id: meta.id, label: meta.label, exitCode: meta.exitCode, text }), 0);
  io.write(`${text}\n`);
  return 0;
}

function list({ io, root, asJson }: ActionContext): number {
  const { outputs, problems } = listOutputs(root);
  if (asJson) return (json(io, { outputs: outputs.map(({ index: _index, ...output }) => output), problems }), 0);
  for (const output of outputs) io.write(`${output.id} ${output.createdAt} exit ${output.exitCode ?? '-'} ${output.bytes} B ${output.label}\n`);
  if (!outputs.length) io.write('No stored outputs.\n');
  for (const problem of problems) io.write(`problem: ${problem}\n`);
  return 0;
}

function purge({ io, args, root, asJson }: ActionContext): number {
  const id = single(args, 'id');
  const days = single(args, 'older-than');
  const all = args.switches.has('all');
  if ([id, days, all || undefined].filter((value) => value !== undefined).length !== 1) throw new UsageError('context purge takes one of --id <id>, --older-than <days> or --all');
  const removed = purgeOutputs(root, { ...(id ? { id } : {}), ...(days ? { olderThanDays: positiveInteger(args, 'older-than', 1, 36_500) } : {}), all });
  if (asJson) return (json(io, { removed }), 0);
  io.write(`Removed ${removed.length} output(s).\n`);
  return 0;
}

function note({ io, args, root, rest }: ActionContext): number {
  const text = rest.join(' ').trim();
  if (!text) throw new UsageError('context note needs the text to record');
  const blocker = args.switches.has('blocker');
  appendJournal(root, { kind: 'note', text: text.slice(0, 2000), ...(blocker ? { blocker: true } : {}) });
  io.write(blocker ? 'Blocker noted in the session journal; the next handoff lists it.\n' : 'Noted in the session journal.\n');
  return 0;
}

function journal({ io, args, root, asJson }: ActionContext): number {
  const { events, unreadable } = readJournal(root, positiveInteger(args, 'limit', 20, 1000));
  if (asJson) return (json(io, { events, unreadable }), 0);
  for (const event of events) io.write(`${event.at} ${event.kind} ${JSON.stringify(Object.fromEntries(Object.entries(event).filter(([key]) => key !== 'at' && key !== 'kind')))}\n`);
  if (unreadable) io.write(`${unreadable} line(s) could not be read.\n`);
  return 0;
}

const ACTIONS = new Map<string, (context: ActionContext) => number | Promise<number>>([
  ['status', status],
  ['index', indexRepository],
  ['impact', impactOf],
  ['symbols', findSymbols],
  ['pack', pack],
  ['run', runCommand],
  ['search', search],
  ['show', show],
  ['list', list],
  ['purge', purge],
  ['note', note],
  ['journal', journal],
]);

/** `context`: Context Intelligence (graph, impact, packs, offloaded outputs, journal). */
export async function commandContext(args: ParsedArgs, io: IO): Promise<number> {
  const root = resolve(io.cwd, single(args, 'project') ?? '.');
  const [action, ...rest] = args.positionals;
  if (args.rest && action !== 'run') throw new UsageError('A lone -- is only used by context run');
  const handler = action === undefined ? undefined : ACTIONS.get(action);
  if (!handler) throw new UsageError(`Usage:\n  ${CONTEXT_USAGE}`);
  return await handler({ io, args, root, asJson: args.switches.has('json'), rest });
}
