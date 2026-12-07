import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { claudeCodeAdapter } from '../adapters/claude-code';
import { codexAdapter } from '../adapters/codex';
import { doctor, MANIFEST_PATH, type DoctorIssue } from '../installer';
import { capabilitiesFor } from '../isolation';
import { redactText } from '../shared/redact';
import { channelOf, type Channel } from './channel';
import { resolveExecutable } from './isolation';

/**
 * `diagnose`: everything a person needs to know before installing, or to fix an install without
 * asking a maintainer. Read-only. Prints versions, paths and statuses; never the value of an
 * environment variable, a credential or a file's contents.
 */
export type CheckStatus = 'PASS' | 'WARN' | 'FAIL' | 'INFO';

export interface DiagnoseCheck {
  id: string;
  status: CheckStatus;
  detail: string;
  /** What to do about it; absent when there is nothing to do. */
  fix?: string;
}

export interface DiagnoseReport {
  schemaVersion: 'diagnose/v1';
  toolkit: { name: string; version: string; channel: Channel };
  platform: { os: string; arch: string; node: string };
  project: string;
  checks: DiagnoseCheck[];
  summary: { fail: number; warn: number };
}

/** Platforms the CI matrix runs the full test suite on. */
const TESTED_PLATFORMS = new Set(['darwin', 'linux', 'win32']);

export interface DiagnoseOptions {
  root: string;
  packageRoot: string;
  /** Finds a program on PATH; injectable for tests. */
  which?: (name: string) => string | null;
  /** Runs `<program> --version`; injectable for tests. Returns the first line or null. */
  versionOf?: (path: string) => string | null;
  nodeVersion?: string;
  platform?: NodeJS.Platform;
}

function firstLine(text: string): string {
  return text.split(/\r?\n/).find((line) => line.trim())?.trim() ?? '';
}

/** `<program> --version` with a short timeout and no shell; the host programs are the user's own tools. */
function programVersion(path: string): string | null {
  const result = spawnSync(path, ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
  if (result.status !== 0) return null;
  return firstLine(result.stdout).slice(0, 80) || null;
}

function lowestNode(range: string | undefined): number | null {
  const match = /^>=\s*(\d+)/.exec(range ?? '');
  return match ? Number(match[1]) : null;
}

function nodeCheck(version: string, engines: string | undefined): DiagnoseCheck {
  const needed = lowestNode(engines);
  const major = Number(/^v?(\d+)/.exec(version)?.[1] ?? 0);
  if (needed === null) return { id: 'node', status: 'WARN', detail: `${version}; the package declares no engines.node` };
  if (major >= needed) return { id: 'node', status: 'PASS', detail: `${version} (needs ${engines})` };
  return { id: 'node', status: 'FAIL', detail: `${version}, but Syntra needs ${engines}`, fix: `Install Node.js ${needed} or later (https://nodejs.org), then run diagnose again.` };
}

function platformCheck(platform: NodeJS.Platform, arch: string): DiagnoseCheck {
  return TESTED_PLATFORMS.has(platform)
    ? { id: 'platform', status: 'PASS', detail: `${platform} ${arch} (tested in CI)` }
    : { id: 'platform', status: 'WARN', detail: `${platform} ${arch} is not tested`, fix: 'It may work; report what fails (docs/getting-started/FEEDBACK.md).' };
}

function projectCheck(root: string): DiagnoseCheck {
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    return { id: 'project', status: 'FAIL', detail: `${root} is not a directory`, fix: 'Run the command inside your project, or pass its directory: diagnose <dir>.' };
  }
  try {
    accessSync(root, constants.W_OK);
  } catch {
    return { id: 'project', status: 'FAIL', detail: `${root} is not writable`, fix: 'Setup writes configuration files here: fix the directory permissions or run as its owner.' };
  }
  return { id: 'project', status: 'PASS', detail: `${root} exists and is writable` };
}

function gitChecks(root: string, which: (name: string) => string | null): DiagnoseCheck[] {
  if (!which('git')) {
    return [{ id: 'git', status: 'WARN', detail: 'git is not on PATH', fix: 'Install git: regression gates and `impact` need it; setup and rollback work without it.' }];
  }
  const status = spawnSync('git', ['-C', root, 'status', '--porcelain'], { encoding: 'utf8', timeout: 20_000 });
  if (status.status !== 0) {
    return [{ id: 'git', status: 'WARN', detail: 'the project is not a git repository', fix: 'Run `git init` and commit, so you can review and undo what setup writes with git as well.' }];
  }
  const changed = status.stdout.split(/\r?\n/).filter(Boolean).length;
  return changed
    ? [{ id: 'git', status: 'WARN', detail: `${changed} uncommitted change(s)`, fix: 'Commit or stash first, so the files setup writes are the only change to review.' }]
    : [{ id: 'git', status: 'PASS', detail: 'git repository, working tree clean' }];
}

function hostChecks(which: (name: string) => string | null, versionOf: (path: string) => string | null): DiagnoseCheck[] {
  const hosts = [
    { id: 'host.claude-code', name: 'Claude Code', program: 'claude', install: 'https://docs.claude.com/en/docs/claude-code' },
    { id: 'host.codex', name: 'Codex', program: 'codex', install: 'https://github.com/openai/codex' },
  ];
  const found = hosts.map((host) => ({ host, path: which(host.program) }));
  const none = found.every((item) => item.path === null);
  return found.map(({ host, path }) => {
    if (path) return { id: host.id, status: 'PASS', detail: `${host.program} ${versionOf(path) ?? '(version unknown)'} at ${path}` };
    return {
      id: host.id,
      status: none ? 'WARN' : 'INFO',
      detail: `${host.program} is not on PATH`,
      fix: none
        ? `Install Claude Code or Codex to use what setup installs (${host.install}). The configuration can be installed first.`
        : `Only needed if you want ${host.name} as well (${host.install}).`,
    };
  });
}

function existingConfigCheck(root: string, installed: boolean): DiagnoseCheck {
  const artifacts = [claudeCodeAdapter, codexAdapter].flatMap((adapter) => adapter.detectExistingConfig(root).artifacts);
  if (installed || artifacts.length === 0) return { id: 'existing-config', status: 'PASS', detail: installed ? 'managed by Syntra' : 'no Claude Code or Codex configuration yet' };
  return {
    id: 'existing-config',
    status: 'INFO',
    detail: `existing host configuration: ${artifacts.join(', ')}`,
    fix: 'Setup keeps it: JSON settings are merged, instructions go in a marked section, and a file you wrote is never overwritten (the new version is written next to it). Review with `diff` first.',
  };
}

const ISSUE_FIX: Record<DoctorIssue['code'], string> = {
  NOT_INSTALLED: 'Run `init` (or `setup`).',
  MISSING: 'Run `update` to write it again, or `uninstall` if you removed it on purpose.',
  MODIFIED: 'Your edit is kept. `update` writes the new version next to it as <file>.syntra.new for you to merge.',
  SECTION_MISSING: 'Run `update` to put the managed section back.',
  SECTION_MODIFIED: 'Move your text outside the markers; `update` rewrites the managed section.',
  INVALID_JSON: 'Fix the JSON syntax (the host cannot read it either), then run `doctor` again.',
  PENDING_TRANSACTION: 'An install was interrupted: run `rollback` to restore the state before it.',
  INVALID_TRANSACTION: 'A transaction journal in .syntra/transactions cannot be read: restore it from git, or remove it if you know it is stale.',
};

function installChecks(root: string): DiagnoseCheck[] {
  const report = doctor(root);
  if (!report.manifest) return [{ id: 'install', status: 'INFO', detail: `not installed (${MANIFEST_PATH} is missing)`, fix: ISSUE_FIX.NOT_INSTALLED }];
  const adapters = Object.keys(report.manifest.adapters).join(', ');
  const head: DiagnoseCheck = report.healthy
    ? { id: 'install', status: 'PASS', detail: `installed for ${adapters}, profile ${report.manifest.profile}, toolkit ${report.manifest.toolkitVersion}; ${report.manifest.files.length} managed file(s) unchanged` }
    : { id: 'install', status: 'WARN', detail: `installed for ${adapters}; ${report.issues.length} issue(s) below` };
  const issues = report.issues.map((issue): DiagnoseCheck => ({
    id: `install.${issue.code.toLowerCase().replace(/_/g, '-')}`,
    status: issue.code === 'PENDING_TRANSACTION' || issue.code === 'INVALID_JSON' ? 'FAIL' : 'WARN',
    detail: `${issue.path ? `${issue.path}: ` : ''}${issue.message}`,
    fix: ISSUE_FIX[issue.code],
  }));
  return [head, ...issues];
}

function isolationCheck(): DiagnoseCheck {
  const capabilities = capabilitiesFor('restricted');
  const status = capabilities.profiles.restricted.status;
  return status === 'SUPPORTED'
    ? { id: 'isolation', status: 'PASS', detail: `OS sandbox for \`run deliver --isolation restricted\`: ${capabilities.provider}` }
    : { id: 'isolation', status: 'INFO', detail: `OS sandbox: ${status} (${capabilities.profiles.restricted.reason})`, fix: 'Only needed for `run deliver --isolation restricted`; the policy hook works without it. See `isolation check`.' };
}

export function diagnose(options: DiagnoseOptions): DiagnoseReport {
  const which = options.which ?? resolveExecutable;
  const versionOf = options.versionOf ?? programVersion;
  const pkg = JSON.parse(readFileSync(join(options.packageRoot, 'package.json'), 'utf8')) as { name: string; version: string; engines?: { node?: string } };
  const node = options.nodeVersion ?? process.version;
  const platform = options.platform ?? process.platform;
  const project = projectCheck(options.root);
  const installed = existsSync(join(options.root, MANIFEST_PATH));
  const checks: DiagnoseCheck[] = [
    nodeCheck(node, pkg.engines?.node),
    platformCheck(platform, process.arch),
    project,
    ...(project.status === 'FAIL' ? [] : [...gitChecks(options.root, which), existingConfigCheck(options.root, installed), ...installChecks(options.root)]),
    ...hostChecks(which, versionOf),
    isolationCheck(),
  ];
  return {
    schemaVersion: 'diagnose/v1',
    toolkit: { name: pkg.name, version: pkg.version, channel: channelOf(pkg.version) },
    platform: { os: platform, arch: process.arch, node },
    project: options.root,
    checks,
    summary: { fail: checks.filter((check) => check.status === 'FAIL').length, warn: checks.filter((check) => check.status === 'WARN').length },
  };
}

export function renderDiagnose(report: DiagnoseReport): string {
  const lines = [`Syntra diagnose: ${report.toolkit.name} ${report.toolkit.version} (${report.toolkit.channel} channel)`, ''];
  for (const check of report.checks) {
    lines.push(`  ${check.status.padEnd(5)} ${check.id.padEnd(22)} ${check.detail}`);
    if (check.fix && check.status !== 'PASS') lines.push(`${' '.repeat(30)}→ ${check.fix}`);
  }
  const { fail, warn } = report.summary;
  lines.push('', fail ? `${fail} problem(s) to fix before Syntra can work here.` : warn ? `Ready, with ${warn} warning(s).` : 'Ready.');
  return `${lines.join('\n')}\n`;
}

/**
 * A bug report body: the diagnose result with the home directory shortened to ~ and anything that
 * looks like a credential or personal data redacted. Paste it into an issue as it is.
 */
export function bugReport(report: DiagnoseReport, home: string = homedir()): string {
  const body = [
    '### Environment',
    '',
    `- Syntra: ${report.toolkit.version} (${report.toolkit.channel})`,
    `- OS: ${report.platform.os} ${report.platform.arch}`,
    `- Node.js: ${report.platform.node}`,
    '',
    '### diagnose',
    '',
    '```text',
    renderDiagnose(report).trimEnd(),
    '```',
    '',
    '### What happened',
    '',
    '<!-- The command you ran, what you expected, what you saw. Do not paste API keys or source you cannot share. -->',
  ].join('\n');
  const shortened = home ? body.split(home).join('~') : body;
  return `${redactText(shortened).text}\n`;
}
