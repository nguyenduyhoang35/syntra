import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { approvalFile, approvalTemplate, REQUIRED_APPROVALS } from '../../../src/app/release-approval';
import { checkRelease, CHECKLIST_FILE, renderReleaseReport, type CommandResult, type Runner } from '../../../src/app/release-check';
import { writeTree } from '../../helpers/fs-tree';
import { REPO_ROOT } from '../../helpers/repo-root';

/** Owner approvals bound to one version and one release candidate (docs/v2/13 §2). */
const CANDIDATE_TIME = '2026-12-01T10:00:00Z';
const APPROVAL_TIME = '2026-12-02T10:00:00Z';
const NOW = new Date('2026-12-03T10:00:00Z');
const FILES = ['package.json', 'README.md', 'LICENSE', 'bin/cli.js', 'dist/cli/main.js', 'catalog/schemas/a.json'];
const HISTORY = '- [x] **S1** Version chosen — owner: Maintainer\n- [x] **S3** CI green — owner: Maintainer\n';

const ok = (stdout = ''): CommandResult => ({ code: 0, stdout, stderr: '' });

function gitIn(root: string, args: string[], date = CANDIDATE_TIME): string {
  const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
  const result = spawnSync('git', ['-C', root, '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

function commitAll(root: string, message: string, date?: string): string {
  gitIn(root, ['add', '-A']);
  gitIn(root, ['commit', '-q', '-m', message], date);
  return gitIn(root, ['rev-parse', 'HEAD']);
}

interface Candidate {
  root: string;
  sha: string;
}

/** A healthy package at `version`, committed as the release candidate. */
function candidate(version = '2.0.0', changelog = `## [${version}]\n\n- Notes for this release.\n`, extra: Record<string, string> = {}): Candidate {
  const root = writeTree({
    'package.json': JSON.stringify({ name: 'pkg', version, engines: { node: '>=20' }, repository: { url: 'git+https://github.com/owner/repo.git' } }),
    'package-lock.json': JSON.stringify({ name: 'pkg', version, packages: { '': { version } } }),
    LICENSE: 'MIT\n',
    'bin/cli.js': '\n',
    'catalog/schemas/a.json': '{}\n',
    'CHANGELOG.md': changelog,
    'README.md': '# pkg\n',
    'src/cli/main.ts': 'export {};\n',
    '.github/workflows/ci.yml': '      matrix:\n        node: [20, 22]\n',
    [CHECKLIST_FILE]: HISTORY,
    ...extra,
  });
  gitIn(root, ['init', '-q']);
  return { root, sha: commitAll(root, 'candidate') };
}

/** One named person per role, so separation of duties is met unless a test says otherwise. */
const PEOPLE: Record<string, string> = { Maintainer: 'Jane Owner', 'Product Owner': 'Lan Pham', 'Implementer with access to both CLIs': 'Minh Tran' };

function fullApprovals(at = APPROVAL_TIME) {
  return REQUIRED_APPROVALS.map((item) => ({ id: item.id, approvedBy: PEOPLE[item.owner]!, role: item.owner, approvedAt: at, statement: `Checked: ${item.item}` }));
}

function record(target: Candidate, version = '2.0.0', overrides: Record<string, unknown> = {}) {
  return { schemaVersion: 'release-approval/v1', package: 'pkg', version, distTag: 'latest', candidate: target.sha, ci: [{ workflow: 'CI', runId: 101 }], approvals: fullApprovals(), ...overrides };
}

/** Writes the approval record and commits it on top of the candidate, as the owner would. */
function approve(target: Candidate, content: unknown, version = '2.0.0'): void {
  mkdirSync(join(target.root, 'releases'), { recursive: true });
  const path = join(target.root, approvalFile(version));
  writeFileSync(path, `${JSON.stringify(content, null, 2)}\n`);
  commitAll(target.root, 'approve release', APPROVAL_TIME);
}

interface RunShape {
  name?: string;
  path?: string;
  head_repository?: { full_name: string };
  head_sha?: string;
  event?: string;
  status?: string;
  conclusion?: string | null;
}

/** Answers the release commands as a healthy release would, and GitHub as `run` and `jobs` say. */
function runner(target: Candidate, version = '2.0.0', run: RunShape = {}, jobs = [{ name: 'test (ubuntu, 20)', status: 'completed', conclusion: 'success' }], overrides: Record<string, CommandResult> = {}): Runner {
  return (command, args) => {
    const key = `${command} ${args.join(' ')}`;
    if (overrides[key]) return overrides[key];
    if (key === 'npm audit --json') return ok(JSON.stringify({ metadata: { vulnerabilities: { critical: 0, high: 0 } } }));
    if (key === 'node bin/cli.js --version') return ok(`pkg ${version}\n`);
    if (key === 'npm pack --dry-run --json') return ok(JSON.stringify([{ files: FILES.map((path) => ({ path })) }]));
    if (key === 'gh api repos/owner/repo/actions/runs/101') {
      return ok(JSON.stringify({ id: 101, name: 'CI', path: '.github/workflows/ci.yml', head_repository: { full_name: 'owner/repo' }, head_sha: target.sha, event: 'push', status: 'completed', conclusion: 'success', ...run }));
    }
    if (key === 'gh api repos/owner/repo/actions/runs/101/jobs?per_page=100') return ok(JSON.stringify({ total_count: jobs.length, jobs }));
    return ok('done\n');
  };
}

const check = (target: Candidate, run: Runner) => checkRelease({ root: target.root, run, now: NOW });
const gateOf = (report: ReturnType<typeof checkRelease>, id: string) => report.gates.find((item) => item.id === id)!;

describe('release approval: READY needs the right version, CI evidence and every approval', () => {
  it('should be READY with every gate PASS and every owner approval for this candidate', () => {
    const target = candidate();
    approve(target, record(target));

    const report = check(target, runner(target));

    expect(report.blockers).toEqual([]);
    expect(report.status).toBe('READY');
    expect(gateOf(report, 'ci-run')).toMatchObject({ status: 'PASS', evidence: expect.stringContaining('1/1 jobs') as unknown });
    expect(report.approval.items.every((item) => item.status === 'APPROVED')).toBe(true);
    expect(report.approval).toMatchObject({ record: 'releases/2.0.0.json', candidate: target.sha });
    const rendered = renderReleaseReport(report);
    expect(rendered).toContain('## Owner approvals (releases/2.0.0.json)');
    expect(rendered).toContain('Jane Owner');
  });
});

describe('release approval: approvals of another version do not count', () => {
  it('should block 2.0.1 when only the 2.0.0 record exists', () => {
    const target = candidate('2.0.1');
    approve(target, record(target, '2.0.0'), '2.0.0');

    const report = check(target, runner(target, '2.0.1'));

    expect(report.status).toBe('NOT_READY');
    expect(report.blockers).toContain('approval: no approval record releases/2.0.1.json for pkg@2.0.1');
    expect(report.approval.items.every((item) => item.status === 'MISSING')).toBe(true);
  });

  it('should block a record filed under the new version that approves the old one', () => {
    const target = candidate('2.0.1');
    approve(target, record(target, '2.0.0'), '2.0.1');

    expect(check(target, runner(target, '2.0.1')).blockers).toContain('approval: releases/2.0.1.json approves pkg@2.0.0, not pkg@2.0.1');
  });

  it('should block when the code changed after the approved candidate', () => {
    const target = candidate();
    approve(target, record(target));
    writeFileSync(join(target.root, 'src/cli/main.ts'), 'export const changed = true;\n');
    commitAll(target.root, 'late change', APPROVAL_TIME);

    expect(check(target, runner(target)).blockers).toContain(`approval: changed since the approved candidate ${target.sha.slice(0, 12)}: src/cli/main.ts`);
  });

  it('should block a candidate that is not in the history of the release commit', () => {
    const target = candidate();
    approve(target, record(target, '2.0.0', { candidate: 'a'.repeat(40) }));

    expect(check(target, runner(target)).blockers).toContain(`approval: candidate ${'a'.repeat(12)} is not a commit of this repository`);
  });

  it('should block uncommitted changes, since the published files would not match the commit', () => {
    const target = candidate();
    approve(target, record(target));
    writeFileSync(join(target.root, 'README.md'), '# edited\n');

    expect(check(target, runner(target)).blockers).toContain('uncommitted changes: the published files would not match the release commit');
  });

  it('should block a prerelease on latest and a tag that differs from publishConfig.tag', () => {
    const pre = candidate('2.1.0-rc.1');
    approve(pre, record(pre, '2.1.0-rc.1'), '2.1.0-rc.1');
    expect(check(pre, runner(pre, '2.1.0-rc.1')).blockers).toContain('approval: prerelease 2.1.0-rc.1 cannot go to the dist-tag latest');

    const tagged = candidate('2.0.0', '## [2.0.0]\n\n- Notes.\n');
    const pkg = JSON.parse(readFileSync(join(tagged.root, 'package.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(join(tagged.root, 'package.json'), JSON.stringify({ ...pkg, publishConfig: { tag: 'next' } }));
    tagged.sha = commitAll(tagged.root, 'publish to next');
    approve(tagged, record(tagged));
    expect(check(tagged, runner(tagged)).blockers).toContain('approval: the record names dist-tag latest, but npm publish would use next (package.json publishConfig.tag)');
  });
});

describe('release approval: a prerelease published to its channel', () => {
  const version = '2.2.0-preview.1';
  const preview = (distTag: string) => {
    const target = candidate(version);
    approve(target, record(target, version, { distTag }), version);
    return checkRelease({ root: target.root, run: runner(target, version), now: NOW, channel: 'preview' });
  };

  it('should be READY when the record names the channel the release workflow publishes to', () => {
    const report = preview('preview');

    expect(report.blockers).toEqual([]);
    expect(report.status).toBe('READY');
  });

  it('should block a record that names another dist-tag than the requested channel', () => {
    expect(preview('beta').blockers).toContain('approval: the record names dist-tag beta, but npm publish --tag preview would use preview');
  });

  it('should offer the version channel as the dist-tag of the template', () => {
    expect(approvalTemplate({ name: 'pkg', version }, 'c'.repeat(40)).distTag).toBe('preview');
  });
});

describe('release approval: a missing or invalid owner approval blocks publishing', () => {
  it('should name the missing item and its owner', () => {
    const target = candidate();
    approve(target, record(target, '2.0.0', { approvals: fullApprovals().filter((item) => item.id !== 'isolation') }));

    const report = check(target, runner(target));

    expect(report.status).toBe('NOT_READY');
    const isolation = REQUIRED_APPROVALS.find((item) => item.id === 'isolation')!;
    expect(report.blockers).toContain(`approval isolation missing: ${isolation.item} (${isolation.owner})`);
  });

  it('should refuse placeholders, duplicates, unknown items, dates before the candidate and dates in the future', () => {
    const target = candidate();
    const approvals = fullApprovals();
    approvals[0]!.approvedBy = 'TBD';
    approvals[1]!.approvedAt = '2026-11-30T10:00:00Z';
    approvals[2]!.approvedAt = '2026-12-09T10:00:00Z';
    approve(target, record(target, '2.0.0', { approvals: [...approvals, { ...approvals[3]! }, { ...approvals[4]!, id: 'made-up' }] }));

    const blockers = check(target, runner(target)).blockers;

    expect(blockers).toContain(`approval ${approvals[0]!.id} invalid: approvedBy "TBD" names no person`);
    // git prints the commit time as Z or +00:00 depending on its version.
    expect(blockers.some((item) => item.startsWith(`approval ${approvals[1]!.id} invalid: approved at 2026-11-30T10:00:00Z, before the candidate commit (2026-12-01T10:00:00`))).toBe(true);
    expect(blockers).toContain(`approval ${approvals[2]!.id} invalid: approved at 2026-12-09T10:00:00Z, after this check ran`);
    expect(blockers).toContain(`approval ${approvals[3]!.id} invalid: approved more than once`);
    expect(blockers).toContain('approval: unknown item made-up in releases/2.0.0.json');
  });

  it('should refuse a record that does not match the schema', () => {
    const target = candidate();
    approve(target, { version: '2.0.0' });

    expect(check(target, runner(target)).blockers.some((item) => item.startsWith('approval: releases/2.0.0.json does not match the release-approval schema'))).toBe(true);
  });
});

describe('release approval: CI evidence comes from GitHub, not from the record alone', () => {
  it('should block without a CI run in the record', () => {
    const target = candidate();
    approve(target, record(target, '2.0.0', { ci: [] }));

    const report = check(target, runner(target));

    expect(gateOf(report, 'ci-run')).toMatchObject({ status: 'FAIL', evidence: 'no CI run named in releases/2.0.0.json' });
    expect(report.status).toBe('NOT_READY');
  });

  it('should block a run of another commit, a pull request run, a failed run and a failed job', () => {
    const target = candidate();
    approve(target, record(target));
    const evidence = (run: RunShape, jobs?: Array<{ name: string; status: string; conclusion: string }>) => gateOf(check(target, runner(target, '2.0.0', run, jobs)), 'ci-run');

    expect(evidence({ head_sha: 'b'.repeat(40) })).toMatchObject({ status: 'FAIL', evidence: expect.stringContaining(`tested ${'b'.repeat(12)}, not the candidate`) as unknown });
    expect(evidence({ event: 'pull_request' }).evidence).toContain('event pull_request');
    expect(evidence({ status: 'in_progress', conclusion: null })).toMatchObject({ status: 'FAIL', evidence: expect.stringContaining('in_progress') as unknown });
    expect(evidence({ conclusion: 'failure' }).status).toBe('FAIL');
    expect(evidence({ name: 'Templates' }).evidence).toContain('is the Templates workflow, not CI');
    expect(evidence({}, [{ name: 'test (windows, 20)', status: 'completed', conclusion: 'cancelled' }]).evidence).toContain('test (windows, 20): cancelled');
    expect(evidence({}, []).evidence).toContain('no jobs');
  });

  it('should be NOT_VERIFIED, which still blocks, when GitHub cannot be asked', () => {
    const target = candidate();
    approve(target, record(target));

    const report = check(target, runner(target, '2.0.0', {}, undefined, { 'gh api repos/owner/repo/actions/runs/101': { code: null, stdout: '', stderr: 'spawn gh ENOENT' } }));

    expect(gateOf(report, 'ci-run')).toMatchObject({ status: 'NOT_VERIFIED', evidence: expect.stringContaining('spawn gh ENOENT') as unknown });
    expect(report.status).toBe('NOT_READY');
  });
});

describe('release approval: release notes are required', () => {
  it('should block a version without a CHANGELOG section or with an empty one', () => {
    const empty = candidate('2.0.0', '## [2.0.0]\n\n## [1.0.0]\n\n- Old notes.\n');
    approve(empty, record(empty));
    expect(gateOf(check(empty, runner(empty)), 'changelog')).toMatchObject({ status: 'FAIL', evidence: 'CHANGELOG.md has "## [2.0.0]" but no notes under it' });

    const none = candidate('2.0.0', '## [1.0.0]\n\n- Old notes.\n');
    approve(none, record(none));
    const report = check(none, runner(none));
    expect(gateOf(report, 'changelog')).toMatchObject({ status: 'FAIL', evidence: 'no "## [2.0.0]" heading in CHANGELOG.md' });
    expect(report.status).toBe('NOT_READY');
  });
});

describe('release approval: ticked boxes of earlier releases are history, not approval', () => {
  it('should stay NOT_READY with every historical box ticked and no approval record', () => {
    const target = candidate();

    const report = check(target, runner(target));

    expect(report.historicalSignOff.every((item) => item.done)).toBe(true);
    expect(report.status).toBe('NOT_READY');
    expect(report.blockers).toContain('approval: no approval record releases/2.0.0.json for pkg@2.0.0');
    expect(renderReleaseReport(report)).toContain('not read as approval');
  });

  it('should keep the repository checklist history readable and block the repository without a record', () => {
    const report = checkRelease({ root: REPO_ROOT, run: () => ok('done\n'), now: NOW });
    expect(report.historicalSignOff.map((item) => item.id)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11']);
    expect(report.status).toBe('NOT_READY');
  });
});

describe('release approval: the template the owner fills in', () => {
  it('should bind the template to the version and commit, and leave every approval for a person', () => {
    const template = approvalTemplate({ name: 'pkg', version: '2.0.0' }, 'c'.repeat(40));

    expect(template).toMatchObject({ schemaVersion: 'release-approval/v1', package: 'pkg', version: '2.0.0', distTag: 'latest', candidate: 'c'.repeat(40) });
    expect(template.approvals.map((item) => item.id)).toEqual(REQUIRED_APPROVALS.map((item) => item.id));
    expect(template.approvals.every((item) => item.approvedBy === '' && item.approvedAt === '')).toBe(true);
  });

  it('should list exactly the required items in the release checklist', () => {
    const checklist = readFileSync(join(REPO_ROOT, CHECKLIST_FILE), 'utf8');
    const section = checklist.slice(checklist.indexOf('## 2. Owner approval'), checklist.indexOf('### Steps'));
    const rows = [...section.matchAll(/^\| `([a-z-]+)` \| .+ \| (.+) \|$/gm)].map(([, id, owner]) => ({ id, owner }));
    expect(rows).toEqual(REQUIRED_APPROVALS.map(({ id, owner }) => ({ id, owner })));
  });

  it('should keep publishing behind the release check', () => {
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.prepublishOnly).toBe('npm run release:check');
    expect(pkg.scripts['release:check']).toBe('npm run build && node dist/app/release-check.js');
  });
});

describe('release approval: adversarial records and release commits', () => {
  it('should refuse an approval given under another role, or by a role instead of a person', () => {
    const target = candidate();
    const approvals = fullApprovals();
    approvals.find((item) => item.id === 'isolation')!.role = 'Maintainer';
    approvals.find((item) => item.id === 'ci')!.approvedBy = 'Maintainer';
    approvals.find((item) => item.id === 'security')!.approvedBy = 'me';
    approve(target, record(target, '2.0.0', { approvals }));

    const blockers = check(target, runner(target)).blockers;

    expect(blockers).toContain('approval isolation invalid: approved as "Maintainer", but this item belongs to the Product Owner');
    expect(blockers).toContain('approval ci invalid: approvedBy "Maintainer" names no person');
    expect(blockers).toContain('approval security invalid: approvedBy "me" names no person');
  });

  it('should refuse a time that matches the pattern but is not a real date', () => {
    const target = candidate();
    const approvals = fullApprovals();
    approvals[0]!.approvedAt = '2026-12-32T10:00:00Z';
    approvals[1]!.approvedAt = '2026-02-30T10:00:00Z';
    approvals[2]!.approvedAt = '2026-12-02T25:00:00Z';
    approve(target, record(target, '2.0.0', { approvals }));

    const blockers = check(target, runner(target)).blockers;

    expect(blockers).toContain(`approval ${approvals[0]!.id} invalid: approved at 2026-12-32T10:00:00Z, which is not a real date and time`);
    expect(blockers).toContain(`approval ${approvals[1]!.id} invalid: approved at 2026-02-30T10:00:00Z, which is not a real date and time`);
    expect(blockers).toContain(`approval ${approvals[2]!.id} invalid: approved at 2026-12-02T25:00:00Z, which is not a real date and time`);
  });

  it('should not let one person approve every role silently, and should show it when stated', () => {
    const target = candidate();
    const solo = fullApprovals().map((item) => ({ ...item, approvedBy: 'Jane Owner' }));
    approve(target, record(target, '2.0.0', { approvals: solo }));

    const silent = check(target, runner(target));
    expect(silent.approval.separationOfDuties).toBe('NOT_MET');
    expect(silent.blockers.some((item) => item.startsWith('approval: Jane Owner approves as Maintainer, Product Owner, Implementer with access to both CLIs: separation of duties is not met'))).toBe(true);

    approve(target, record(target, '2.0.0', { approvals: solo, singleApproverNote: 'The project has one maintainer; nobody else reviewed this release.' }));
    const stated = check(target, runner(target));
    expect(stated.status).toBe('READY');
    expect(stated.approval).toMatchObject({ separationOfDuties: 'NOT_MET', approvers: [{ name: 'Jane Owner', roles: ['Maintainer', 'Product Owner', 'Implementer with access to both CLIs'] }] });
    expect(renderReleaseReport(stated)).toContain('- Single approver: The project has one maintainer; nobody else reviewed this release.');
    expect(renderReleaseReport(stated)).toContain('- Separation of duties: NOT_MET');
  });

  it('should report separation of duties as met when each role has its own person', () => {
    const target = candidate();
    approve(target, record(target));

    expect(check(target, runner(target)).approval.separationOfDuties).toBe('MET');
  });

  it('should ignore a record that is only on disk, even when git is told to hide untracked files', () => {
    const target = candidate();
    gitIn(target.root, ['config', 'status.showUntrackedFiles', 'no']);
    mkdirSync(join(target.root, 'releases'), { recursive: true });
    writeFileSync(join(target.root, approvalFile('2.0.0')), JSON.stringify(record(target)));

    const report = check(target, runner(target));

    expect(report.status).toBe('NOT_READY');
    expect(report.blockers).toContain('approval: releases/2.0.0.json is not committed; only the record in the release commit counts');
  });

  it('should block package.json or CHANGELOG edits made after the approval', () => {
    const target = candidate();
    approve(target, record(target));
    writeFileSync(join(target.root, 'CHANGELOG.md'), '## [2.0.0]\n\n- Rewritten after approval.\n');
    const pkg = JSON.parse(readFileSync(join(target.root, 'package.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(join(target.root, 'package.json'), JSON.stringify({ ...pkg, scripts: { postinstall: 'node x.js' } }));
    commitAll(target.root, 'after approval', APPROVAL_TIME);

    expect(check(target, runner(target)).blockers).toContain(`approval: changed since the approved candidate ${target.sha.slice(0, 12)}: CHANGELOG.md, package.json`);
  });

  it('should see a file deleted by renaming it to the record path', () => {
    const draft = (sha: string) => JSON.stringify(record({ root: '', sha }), null, 2);
    const target = candidate('2.0.0', undefined, { 'notes/draft.json': draft('0'.repeat(40)) });
    mkdirSync(join(target.root, 'releases'), { recursive: true });
    gitIn(target.root, ['mv', 'notes/draft.json', approvalFile('2.0.0')]);
    writeFileSync(join(target.root, approvalFile('2.0.0')), draft(target.sha));
    commitAll(target.root, 'approve by renaming a draft', APPROVAL_TIME);

    expect(check(target, runner(target)).blockers).toContain(`approval: changed since the approved candidate ${target.sha.slice(0, 12)}: notes/draft.json`);
  });

  it('should refuse a CI run from another workflow file named CI, or from another repository', () => {
    const target = candidate();
    approve(target, record(target));
    const evidence = (run: RunShape) => gateOf(check(target, runner(target, '2.0.0', run)), 'ci-run');

    expect(evidence({ path: '.github/workflows/always-green.yml' })).toMatchObject({ status: 'FAIL', evidence: expect.stringContaining('ran .github/workflows/always-green.yml, not .github/workflows/ci.yml') as unknown });
    expect(evidence({ head_repository: { full_name: 'someone/fork' } })).toMatchObject({ status: 'FAIL', evidence: expect.stringContaining('ran on someone/fork, not owner/repo') as unknown });
  });

  it('should block a published file that git does not track, such as one under an ignored folder', () => {
    const target = candidate();
    approve(target, record(target));
    const packed = ok(JSON.stringify([{ files: [...FILES, 'templates/web/build/extra.js'].map((path) => ({ path })) }]));

    const report = check(target, runner(target, '2.0.0', {}, undefined, { 'npm pack --dry-run --json': packed }));

    expect(gateOf(report, 'package-committed')).toMatchObject({ status: 'FAIL', evidence: '1: templates/web/build/extra.js: published, but not in the release commit' });
    expect(report.status).toBe('NOT_READY');
  });

  it('should block a lockfile that names another version', () => {
    const target = candidate('2.0.0', undefined, { 'package-lock.json': JSON.stringify({ version: '1.9.0', packages: { '': { version: '1.9.0' } } }) });
    approve(target, record(target));

    expect(gateOf(check(target, runner(target)), 'version')).toMatchObject({ status: 'FAIL', evidence: 'package.json 2.0.0; package-lock.json 1.9.0 / 1.9.0' });
  });
});
