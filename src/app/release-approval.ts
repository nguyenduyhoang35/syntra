import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SchemaValidator } from '../registry';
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

/** Workflows whose run on the candidate must pass. Templates runs only when templates change. */
const REQUIRED_WORKFLOWS = ['CI'];
/** A run on these events tested exactly the candidate commit; a pull request run tests a merge. */
const CANDIDATE_EVENTS = ['push', 'workflow_dispatch'];
const PLACEHOLDER = /^\s*(tbd|todo|n\/?a|none|unknown|-+|\?+|<.*>)?\s*$/i;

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
}

export type ApprovalStatus = 'APPROVED' | 'MISSING' | 'INVALID';

export interface ApprovalItem extends RequiredApproval {
  status: ApprovalStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  detail: string | null;
}

export interface ApprovalReport {
  record: string;
  candidate: string | null;
  items: ApprovalItem[];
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
    distTag: pkg.publishConfig?.tag ?? 'latest',
    candidate,
    ci: [{ workflow: 'CI', runId: 0 }],
    approvals: REQUIRED_APPROVALS.map((item) => ({ id: item.id, approvedBy: '', role: item.owner, approvedAt: '', statement: '' })),
  };
}

function readRecord(root: string, path: string, validator: SchemaValidator): { record: ApprovalRecord } | { problem: string } {
  if (!existsSync(join(root, path))) return { problem: 'missing' };
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(join(root, path), 'utf8'));
  } catch {
    return { problem: `${path} is not valid JSON` };
  }
  const check = validator.validate(APPROVAL_SCHEMA, value);
  return check.valid ? { record: value as ApprovalRecord } : { problem: `${path} does not match the release-approval schema: ${check.errors.slice(0, 3).join('; ')}` };
}

/** The record approves this release, of this package, to the tag npm would use. */
function identityProblems(record: ApprovalRecord, pkg: PackageInfo, path: string): string[] {
  const expectedTag = pkg.publishConfig?.tag ?? 'latest';
  return [
    ...(record.package === pkg.name && record.version === pkg.version ? [] : [`${path} approves ${record.package}@${record.version}, not ${pkg.name}@${pkg.version}`]),
    ...(record.distTag === expectedTag ? [] : [`the record names dist-tag ${record.distTag}, but npm publish would use ${expectedTag}${pkg.publishConfig?.tag ? ' (package.json publishConfig.tag)' : ''}`]),
    ...(pkg.version.includes('-') && record.distTag === 'latest' ? [`prerelease ${pkg.version} cannot go to the dist-tag latest`] : []),
  ];
}

/** The release commit is the candidate plus, at most, its approval record. */
function candidateProblems(root: string, candidate: string, path: string): { problems: string[]; committedAt: string | null } {
  if (git(root, ['cat-file', '-e', `${candidate}^{commit}`]) === null) return { problems: [`candidate ${short(candidate)} is not a commit of this repository`], committedAt: null };
  const committedAt = git(root, ['show', '-s', '--format=%cI', candidate]);
  if (git(root, ['merge-base', '--is-ancestor', candidate, 'HEAD']) === null) return { problems: [`candidate ${short(candidate)} is not in the history of HEAD`], committedAt };
  const changed = (git(root, ['diff', '--name-only', candidate, 'HEAD']) ?? '').split('\n').filter((file) => file && file !== path);
  return { problems: changed.length ? [`changed since the approved candidate ${short(candidate)}: ${changed.join(', ')}`] : [], committedAt };
}

function itemOf(required: RequiredApproval, given: Approval[], committedAt: string | null, now: Date): ApprovalItem {
  const base = { ...required, approvedBy: null, approvedAt: null, detail: null };
  if (!given.length) return { ...base, status: 'MISSING' };
  const [approval] = given as [Approval];
  const signed = { ...base, approvedBy: approval.approvedBy, approvedAt: approval.approvedAt };
  const invalid = (detail: string): ApprovalItem => ({ ...signed, status: 'INVALID', detail });
  if (given.length > 1) return invalid('approved more than once');
  if (PLACEHOLDER.test(approval.approvedBy)) return invalid(`approvedBy "${approval.approvedBy}" names no person`);
  if (PLACEHOLDER.test(approval.statement)) return invalid('the statement says nothing about what was checked');
  const at = Date.parse(approval.approvedAt);
  if (committedAt && at < Date.parse(committedAt)) return invalid(`approved at ${approval.approvedAt}, before the candidate commit (${committedAt})`);
  if (at > now.getTime()) return invalid(`approved at ${approval.approvedAt}, after this check ran`);
  return { ...signed, status: 'APPROVED' };
}

/** Reads `releases/<version>.json` and checks it against the package, the repository and the clock. */
export function checkApprovals(root: string, pkg: PackageInfo, validator: SchemaValidator, now: Date): { report: ApprovalReport; record: ApprovalRecord | null } {
  const path = approvalFile(pkg.version);
  const missing = (problems: string[]): { report: ApprovalReport; record: null } => ({
    report: { record: path, candidate: null, items: REQUIRED_APPROVALS.map((item) => itemOf(item, [], null, now)), problems },
    record: null,
  });
  const read = readRecord(root, path, validator);
  if ('problem' in read) return missing([read.problem === 'missing' ? `no approval record ${path} for ${pkg.name}@${pkg.version}` : read.problem]);
  const { record } = read;
  const bound = candidateProblems(root, record.candidate, path);
  const known = new Set(REQUIRED_APPROVALS.map((item) => item.id));
  const unknown = [...new Set(record.approvals.map((item) => item.id).filter((id) => !known.has(id)))].map((id) => `unknown item ${id} in ${path}`);
  const items = REQUIRED_APPROVALS.map((required) => itemOf(required, record.approvals.filter((item) => item.id === required.id), bound.committedAt, now));
  return { report: { record: path, candidate: record.candidate, items, problems: [...identityProblems(record, pkg, path), ...bound.problems, ...unknown] }, record };
}

/** `owner/repo` of a GitHub repository URL in package.json. */
export function githubSlug(repository: PackageInfo['repository']): string | null {
  const url = typeof repository === 'string' ? repository : repository?.url;
  return /github\.com[/:]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(url ?? '')?.[1] ?? null;
}

interface RunInfo {
  name?: string;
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
function runProblem(run: RunInfo, workflow: string, candidate: string): string | null {
  if (run.name !== workflow) return `is the ${run.name} workflow, not ${workflow}`;
  if (run.head_sha !== candidate) return `tested ${short(run.head_sha ?? '')}, not the candidate ${short(candidate)}`;
  if (!CANDIDATE_EVENTS.includes(run.event ?? '')) return `ran on event ${run.event}, which does not test the candidate commit itself`;
  if (run.status !== 'completed' || run.conclusion !== 'success') return `is ${run.status}${run.conclusion ? ` (${run.conclusion})` : ''}`;
  return null;
}

/** One required workflow: the run named in the record, read from GitHub with `gh api`. */
function workflowEvidence(run: Runner, slug: string, ref: { workflow: string; runId: number }, candidate: string): Pick<ReleaseGate, 'status' | 'evidence'> {
  const label = `${ref.workflow} run ${ref.runId}`;
  const runResult = run('gh', ['api', `repos/${slug}/actions/runs/${ref.runId}`]);
  const info = parse<RunInfo>(runResult);
  if (!info) return { status: 'NOT_VERIFIED', evidence: `${label}: could not read it from GitHub: ${unreadable(runResult)}` };
  const problem = runProblem(info, ref.workflow, candidate);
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
    const ref = record.ci.find((item) => item.workflow === workflow);
    return ref ? workflowEvidence(run, slug, ref, record.candidate) : { status: 'FAIL' as const, evidence: `no ${workflow} run named in ${path}` };
  });
  return gate(worstStatus(results.map((item) => item.status)), results.map((item) => item.evidence).join('; '));
}
