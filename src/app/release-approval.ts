import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { SchemaValidator } from '../registry';
import { channelOf } from './channel';
import type { CommandResult, ReleaseGate, Runner } from './release-check';
import { git } from './run-files';

/**
 * Owner approvals for one release (docs/v2/13 §2). Each version has its own record,
 * `releases/<version>.json`, written and committed by the people who approve. It names the release
 * candidate commit, the CI run that tested it and one approval per required item. The release check
 * only reads it: an approval for another version, another commit or an earlier date does not count.
 */
export const APPROVAL_SCHEMA = 'urn:syntra:contracts:v1:release-approval';
export const approvalFile = (version: string) => `releases/${version}.json`;

export interface RequiredApproval {
  id: string;
  item: string;
  owner: string;
}

/** Changing this list is a reviewed code change, so it cannot be emptied from the record. */
export const REQUIRED_APPROVALS: RequiredApproval[] = [
  { id: 'version', item: 'Version and npm dist-tag chosen; package.json, the CHANGELOG heading and this record agree', owner: 'Maintainer' },
  { id: 'release-notes', item: 'The CHANGELOG section of this version lists the behaviour changes and the known limitations (NOT_VERIFIED and PARTIAL items)', owner: 'Maintainer' },
  { id: 'ci', item: 'CI passed on the release candidate for every job of the matrix (the run named in this record)', owner: 'Maintainer' },
  { id: 'security', item: 'Changes since the last release to the policy hook, runtime isolation and foundation policy reviewed, or the release notes state they are not reviewed', owner: 'Maintainer' },
  { id: 'isolation', item: 'ADR-017 Runtime Isolation accepted, or the release notes state that `restricted` is a preview', owner: 'Product Owner' },
  { id: 'host-delivery', item: 'Delivery verified with installed Claude Code and Codex CLIs, or the release notes state what is not verified', owner: 'Implementer with access to both CLIs' },
  { id: 'evaluation', item: 'Routing and benchmark figures reviewed by a second person, or the release notes call them development-set figures', owner: 'Product Owner' },
  { id: 'support-window', item: 'Support window for earlier versions stated in the release notes or SECURITY.md', owner: 'Maintainer' },
];

/** Workflows whose run on the candidate must pass, by name and file. Templates runs only when templates change. */
const REQUIRED_WORKFLOWS = [{ name: 'CI', path: '.github/workflows/ci.yml' }];
type Workflow = (typeof REQUIRED_WORKFLOWS)[number];
/** A run on these events tested exactly the candidate commit; a pull request run tests a merge. */
const CANDIDATE_EVENTS = ['push', 'workflow_dispatch'];
const PLACEHOLDER = /^\s*(tbd|todo|n\/?a|none|unknown|-+|\?+|<.*>)?\s*$/i;
/** Words that name a role or nobody, not a person who can be asked about the approval. */
const NOT_A_PERSON = new Set([
  ...['owner', 'maintainer', 'product owner', 'implementer', 'reviewer', 'admin', 'me', 'self', 'test', 'example', 'someone', 'anonymous', 'ci', 'bot'],
  ...REQUIRED_APPROVALS.map((item) => item.owner.toLowerCase()),
]);
const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/;

export interface Approval {
  id: string;
  approvedBy: string;
  role: string;
  approvedAt: string;
  statement: string;
}

export interface ApprovalRecord {
  schemaVersion: 'release-approval/v1';
  package: string;
  version: string;
  distTag: string;
  candidate: string;
  ci: Array<{ workflow: string; runId: number }>;
  approvals: Approval[];
  /** Required when one person approves for more than one role: says so, and why, in plain words. */
  singleApproverNote?: string;
}

export type ApprovalStatus = 'APPROVED' | 'MISSING' | 'INVALID';

export interface ApprovalItem extends RequiredApproval {
  status: ApprovalStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  detail: string | null;
}

/** MET: each role approved by its own person. NOT_MET: one person approved for several roles. */
export type SeparationOfDuties = 'MET' | 'NOT_MET' | 'NOT_APPLICABLE';

export interface ApprovalReport {
  record: string;
  candidate: string | null;
  items: ApprovalItem[];
  approvers: Array<{ name: string; roles: string[] }>;
  separationOfDuties: SeparationOfDuties;
  singleApproverNote: string | null;
  problems: string[];
}

export interface PackageInfo {
  name: string;
  version: string;
  publishConfig?: { tag?: string };
  repository?: string | { url?: string };
}

const short = (sha: string) => sha.slice(0, 12);

/** The skeleton an owner fills in: every approval is left empty, so it fails until a person signs. */
export function approvalTemplate(pkg: Pick<PackageInfo, 'name' | 'version' | 'publishConfig'>, candidate: string): ApprovalRecord {
  return {
    schemaVersion: 'release-approval/v1',
    package: pkg.name,
    version: pkg.version,
    distTag: pkg.publishConfig?.tag ?? channelOf(pkg.version),
    candidate,
    ci: [{ workflow: 'CI', runId: 0 }],
    approvals: REQUIRED_APPROVALS.map((item) => ({ id: item.id, approvedBy: '', role: item.owner, approvedAt: '', statement: '' })),
  };
}

/** The record as committed in HEAD: a file that is only on disk has not been through review. */
function readRecord(root: string, path: string, validator: SchemaValidator): { record: ApprovalRecord } | { problem: string } {
  const committed = git(root, ['show', `HEAD:${path}`]);
  if (committed === null) return { problem: existsSync(join(root, path)) ? `${path} is not committed; only the record in the release commit counts` : 'missing' };
  let value: unknown;
  try {
    value = JSON.parse(committed);
  } catch {
    return { problem: `${path} is not valid JSON` };
  }
  const check = validator.validate(APPROVAL_SCHEMA, value);
  return check.valid ? { record: value as ApprovalRecord } : { problem: `${path} does not match the release-approval schema: ${check.errors.slice(0, 3).join('; ')}` };
}

/** Where npm publish puts the release: the requested channel (`--tag`), else publishConfig.tag, else latest. */
function publishTarget(pkg: PackageInfo, channel: string | undefined): { tag: string; command: string; source: string } {
  if (channel !== undefined) return { tag: channel, command: `npm publish --tag ${channel}`, source: '' };
  const configured = pkg.publishConfig?.tag;
  return { tag: configured ?? 'latest', command: 'npm publish', source: configured ? ' (package.json publishConfig.tag)' : '' };
}

/** The record approves this release, of this package, to the tag npm would use. */
function identityProblems(record: ApprovalRecord, pkg: PackageInfo, path: string, channel: string | undefined): string[] {
  const target = publishTarget(pkg, channel);
  return [
    ...(record.package === pkg.name && record.version === pkg.version ? [] : [`${path} approves ${record.package}@${record.version}, not ${pkg.name}@${pkg.version}`]),
    ...(record.distTag === target.tag ? [] : [`the record names dist-tag ${record.distTag}, but ${target.command} would use ${target.tag}${target.source}`]),
    ...(pkg.version.includes('-') && record.distTag === 'latest' ? [`prerelease ${pkg.version} cannot go to the dist-tag latest`] : []),
  ];
}

/** The release commit is the candidate plus, at most, its approval record. */
function candidateProblems(root: string, candidate: string, path: string): { problems: string[]; committedAt: string | null } {
  if (git(root, ['cat-file', '-e', `${candidate}^{commit}`]) === null) return { problems: [`candidate ${short(candidate)} is not a commit of this repository`], committedAt: null };
  const committedAt = git(root, ['show', '-s', '--format=%cI', candidate]);
  if (git(root, ['merge-base', '--is-ancestor', candidate, 'HEAD']) === null) return { problems: [`candidate ${short(candidate)} is not in the history of HEAD`], committedAt };
  // Without rename detection, a file renamed to the record path still shows as deleted.
  const changed = (git(root, ['diff', '--name-only', '--no-renames', candidate, 'HEAD']) ?? '').split('\n').filter((file) => file && file !== path);
  return { problems: changed.length ? [`changed since the approved candidate ${short(candidate)}: ${changed.join(', ')}`] : [], committedAt };
}

/** A real calendar time: the schema pattern alone accepts 2026-02-30 or 25:00. */
export function validTimestamp(value: string): boolean {
  const parts = TIMESTAMP.exec(value)?.slice(1).map((part) => (part === undefined ? 0 : Number(part)));
  if (!parts) return false;
  const [year, month, day, hour, minute, second, offsetHour, offsetMinute] = parts as [number, number, number, number, number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const sameDay = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return sameDay && hour < 24 && minute < 60 && second < 60 && offsetHour < 24 && offsetMinute < 60;
}

const namesNoPerson = (name: string) => PLACEHOLDER.test(name) || NOT_A_PERSON.has(name.trim().toLowerCase());

function itemOf(required: RequiredApproval, given: Approval[], committedAt: string | null, now: Date): ApprovalItem {
  const base = { ...required, approvedBy: null, approvedAt: null, detail: null };
  if (!given.length) return { ...base, status: 'MISSING' };
  const [approval] = given as [Approval];
  const signed = { ...base, approvedBy: approval.approvedBy, approvedAt: approval.approvedAt };
  const invalid = (detail: string): ApprovalItem => ({ ...signed, status: 'INVALID', detail });
  if (given.length > 1) return invalid('approved more than once');
  if (namesNoPerson(approval.approvedBy)) return invalid(`approvedBy "${approval.approvedBy}" names no person`);
  if (approval.role !== required.owner) return invalid(`approved as "${approval.role}", but this item belongs to the ${required.owner}`);
  if (PLACEHOLDER.test(approval.statement)) return invalid('the statement says nothing about what was checked');
  if (!validTimestamp(approval.approvedAt)) return invalid(`approved at ${approval.approvedAt}, which is not a real date and time`);
  const at = Date.parse(approval.approvedAt);
  if (committedAt && at < Date.parse(committedAt)) return invalid(`approved at ${approval.approvedAt}, before the candidate commit (${committedAt})`);
  if (at > now.getTime()) return invalid(`approved at ${approval.approvedAt}, after this check ran`);
  return { ...signed, status: 'APPROVED' };
}

/**
 * Who approved for which roles. One person approving for several roles is allowed (a project may have
 * one maintainer) but never silent: the record must say so in `singleApproverNote`.
 */
function dutiesOf(record: ApprovalRecord, items: ApprovalItem[], path: string): Pick<ApprovalReport, 'approvers' | 'separationOfDuties' | 'singleApproverNote'> & { problems: string[] } {
  const roles = new Map<string, { name: string; roles: Set<string> }>();
  for (const item of items.filter((entry) => entry.approvedBy !== null)) {
    const key = item.approvedBy!.trim().toLowerCase();
    const entry = roles.get(key) ?? { name: item.approvedBy!.trim(), roles: new Set<string>() };
    entry.roles.add(item.owner);
    roles.set(key, entry);
  }
  const approvers = [...roles.values()].map((entry) => ({ name: entry.name, roles: [...entry.roles] }));
  const shared = approvers.filter((entry) => entry.roles.length > 1);
  const note = record.singleApproverNote?.trim() || null;
  const separationOfDuties: SeparationOfDuties = approvers.length === 0 ? 'NOT_APPLICABLE' : shared.length ? 'NOT_MET' : 'MET';
  const unexplained = shared.length > 0 && PLACEHOLDER.test(note ?? '');
  const problems = unexplained ? shared.map((entry) => `${entry.name} approves as ${entry.roles.join(', ')}: separation of duties is not met; say so in singleApproverNote of ${path} and in the release notes`) : [];
  return { approvers, separationOfDuties, singleApproverNote: note, problems };
}

/** Reads `releases/<version>.json` and checks it against the package, the repository and the clock. */
export function checkApprovals(root: string, pkg: PackageInfo, validator: SchemaValidator, now: Date, channel?: string): { report: ApprovalReport; record: ApprovalRecord | null } {
  const path = approvalFile(pkg.version);
  const missing = (problems: string[]): { report: ApprovalReport; record: null } => ({
    report: { record: path, candidate: null, items: REQUIRED_APPROVALS.map((item) => itemOf(item, [], null, now)), approvers: [], separationOfDuties: 'NOT_APPLICABLE', singleApproverNote: null, problems },
    record: null,
  });
  const read = readRecord(root, path, validator);
  if ('problem' in read) return missing([read.problem === 'missing' ? `no approval record ${path} for ${pkg.name}@${pkg.version}` : read.problem]);
  const { record } = read;
  const bound = candidateProblems(root, record.candidate, path);
  const known = new Set(REQUIRED_APPROVALS.map((item) => item.id));
  const unknown = [...new Set(record.approvals.map((item) => item.id).filter((id) => !known.has(id)))].map((id) => `unknown item ${id} in ${path}`);
  const items = REQUIRED_APPROVALS.map((required) => itemOf(required, record.approvals.filter((item) => item.id === required.id), bound.committedAt, now));
  const { problems: duties, ...separation } = dutiesOf(record, items, path);
  return { report: { record: path, candidate: record.candidate, items, ...separation, problems: [...identityProblems(record, pkg, path, channel), ...bound.problems, ...unknown, ...duties] }, record };
}

/** `owner/repo` of a GitHub repository URL in package.json. */
export function githubSlug(repository: PackageInfo['repository']): string | null {
  const url = typeof repository === 'string' ? repository : repository?.url;
  return /github\.com[/:]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(url ?? '')?.[1] ?? null;
}

interface RunInfo {
  name?: string;
  path?: string;
  head_repository?: { full_name?: string } | null;
  head_sha?: string;
  event?: string;
  status?: string;
  conclusion?: string | null;
}

interface JobsInfo {
  total_count?: number;
  jobs?: Array<{ name: string; status: string; conclusion: string | null }>;
}

const parse = <T>(result: CommandResult): T | null => {
  if (result.code !== 0) return null;
  try {
    return JSON.parse(result.stdout) as T;
  } catch {
    return null;
  }
};
const unreadable = (result: CommandResult) => (result.stderr || result.stdout).trim().split('\n').at(-1) || `exit ${result.code}`;

/** Why the run does not prove that CI passed on the candidate, or null when it does. */
function runProblem(run: RunInfo, workflow: Workflow, slug: string, candidate: string): string | null {
  if (run.name !== workflow.name) return `is the ${run.name} workflow, not ${workflow.name}`;
  // Any workflow file can call itself CI; only the reviewed one counts.
  if (run.path !== workflow.path) return `ran ${run.path ?? 'an unnamed workflow file'}, not ${workflow.path}`;
  if (run.head_repository?.full_name !== slug) return `ran on ${run.head_repository?.full_name ?? 'an unknown repository'}, not ${slug}`;
  if (run.head_sha !== candidate) return `tested ${short(run.head_sha ?? '')}, not the candidate ${short(candidate)}`;
  if (!CANDIDATE_EVENTS.includes(run.event ?? '')) return `ran on event ${run.event}, which does not test the candidate commit itself`;
  if (run.status !== 'completed' || run.conclusion !== 'success') return `is ${run.status}${run.conclusion ? ` (${run.conclusion})` : ''}`;
  return null;
}

/** One required workflow: the run named in the record, read from GitHub with `gh api`. */
function workflowEvidence(run: Runner, slug: string, workflow: Workflow, ref: { workflow: string; runId: number }, candidate: string): Pick<ReleaseGate, 'status' | 'evidence'> {
  const label = `${ref.workflow} run ${ref.runId}`;
  const runResult = run('gh', ['api', `repos/${slug}/actions/runs/${ref.runId}`]);
  const info = parse<RunInfo>(runResult);
  if (!info) return { status: 'NOT_VERIFIED', evidence: `${label}: could not read it from GitHub: ${unreadable(runResult)}` };
  const problem = runProblem(info, workflow, slug, candidate);
  if (problem) return { status: 'FAIL', evidence: `${label} ${problem}` };
  const jobsResult = run('gh', ['api', `repos/${slug}/actions/runs/${ref.runId}/jobs?per_page=100`]);
  const jobs = parse<JobsInfo>(jobsResult);
  if (!jobs?.jobs) return { status: 'NOT_VERIFIED', evidence: `${label}: could not read its jobs from GitHub: ${unreadable(jobsResult)}` };
  if (!jobs.jobs.length) return { status: 'FAIL', evidence: `${label} has no jobs` };
  if ((jobs.total_count ?? 0) > jobs.jobs.length) return { status: 'NOT_VERIFIED', evidence: `${label}: ${jobs.total_count} jobs, only ${jobs.jobs.length} read` };
  const failed = jobs.jobs.filter((job) => job.conclusion !== 'success').map((job) => `${job.name}: ${job.conclusion ?? job.status}`);
  if (failed.length) return { status: 'FAIL', evidence: `${label}: ${failed.join('; ')}` };
  return { status: 'PASS', evidence: `${label} on ${short(candidate)}: success, ${jobs.jobs.length}/${jobs.jobs.length} jobs` };
}

/** FAIL over NOT_VERIFIED over PASS. */
function worstStatus(statuses: Array<ReleaseGate['status']>): ReleaseGate['status'] {
  if (statuses.includes('FAIL')) return 'FAIL';
  if (statuses.includes('NOT_VERIFIED')) return 'NOT_VERIFIED';
  return 'PASS';
}

/** CI evidence is the GitHub run itself: a record that only claims success proves nothing. */
export function ciRunGate(run: Runner, pkg: PackageInfo, record: ApprovalRecord | null): ReleaseGate {
  const title = 'CI passed on the release candidate (GitHub)';
  const gate = (status: ReleaseGate['status'], evidence: string): ReleaseGate => ({ id: 'ci-run', title, status, evidence });
  const path = approvalFile(pkg.version);
  if (!record) return gate('NOT_VERIFIED', `no approval record ${path} names a CI run`);
  const slug = githubSlug(pkg.repository);
  if (!slug) return gate('NOT_VERIFIED', 'package.json repository is not a GitHub repository, so the CI run cannot be read');
  const results = REQUIRED_WORKFLOWS.map((workflow) => {
    const ref = record.ci.find((item) => item.workflow === workflow.name);
    return ref ? workflowEvidence(run, slug, workflow, ref, record.candidate) : { status: 'FAIL' as const, evidence: `no ${workflow.name} run named in ${path}` };
  });
  return gate(worstStatus(results.map((item) => item.status)), results.map((item) => item.evidence).join('; '));
}
