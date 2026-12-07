#!/usr/bin/env node
'use strict';

/**
 * Verifies the npm package as a user receives it (docs/releases/RELEASE-ACCEPTANCE.md, "Package"):
 *
 *   1. pack this source tree (or take --tarball) and record its SHA-256;
 *   2. check the file list: runtime files present, sources, tests and secrets absent;
 *   3. install it into an empty directory with --ignore-scripts, as `npm i create-syntra` would;
 *   4. run both bins from node_modules/.bin;
 *   5. first run on a copy of examples/orders-api: init, doctor, diagnose, gates;
 *   6. with --previous <tgz>: install the previous version, setup, upgrade with `update`, rollback,
 *      uninstall back to the project before the first setup;
 *   7. repack the same files as X.Y.Z-beta.1 and check that the beta channel asks for --experimental.
 *
 * Usage: node scripts/verify-package.cjs --out <dir> [--tarball <tgz>] [--previous <tgz>]
 * Writes <dir>/evidence.md, <dir>/logs/*.log and the tarballs. Exit 0 only if every check passed.
 * It never runs a lifecycle script of the installed packages.
 */
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.join(__dirname, '..');
const SAMPLE = path.join(REPO, 'examples', 'orders-api');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function option(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : undefined;
}

const out = option('out');
if (!out) {
  process.stderr.write('Usage: node scripts/verify-package.cjs --out <dir> [--tarball <tgz>] [--previous <tgz>]\n');
  process.exit(1);
}
const OUT = path.resolve(out);
const LOGS = path.join(OUT, 'logs');
fs.mkdirSync(LOGS, { recursive: true });
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'syntra-verify-'));
const checks = [];
let logCount = 0;

function run(label, command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', shell: process.platform === 'win32' && command === NPM, timeout: 10 * 60_000, ...options });
  logCount += 1;
  const file = path.join(LOGS, `${String(logCount).padStart(2, '0')}-${label}.log`);
  fs.writeFileSync(file, `$ ${command} ${args.join(' ')}\n(cwd ${options.cwd ?? process.cwd()})\nexit ${result.status}\n\n--- stdout\n${result.stdout ?? ''}\n--- stderr\n${result.stderr ?? ''}\n`);
  return { code: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', log: path.relative(OUT, file) };
}

function check(id, ok, detail) {
  checks.push({ id, status: ok ? 'PASS' : 'FAIL', detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}\n`);
  return ok;
}

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function hashTree(root, prefix = '') {
  const hashes = {};
  for (const entry of fs.readdirSync(path.join(root, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (rel === '.git' || rel === '.syntra') continue;
    if (entry.isDirectory()) Object.assign(hashes, hashTree(root, rel));
    else hashes[rel] = sha256(path.join(root, rel));
  }
  return hashes;
}

function gitEnv(root) {
  fs.writeFileSync(path.join(root, '.gitconfig'), '[user]\n\tname = Verify\n\temail = verify@example.com\n');
  return { ...process.env, GIT_CONFIG_GLOBAL: path.join(root, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
}

function sampleProject(name) {
  const root = path.join(WORK, name);
  fs.cpSync(SAMPLE, root, { recursive: true });
  const env = gitEnv(root);
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'sample']]) spawnSync('git', ['-C', root, ...args], { env });
  return { root, env };
}

/** Installs a tarball into a new, empty directory without running any lifecycle script. */
function consumer(name, tarball) {
  const dir = path.join(WORK, name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "consumer", "private": true }\n');
  const result = run(`install-${name}`, NPM, ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error', tarball], { cwd: dir });
  return { dir, result, cli: path.join(dir, 'node_modules', 'create-syntra', 'bin', 'cli.js'), bin: (name_) => path.join(dir, 'node_modules', '.bin', process.platform === 'win32' ? `${name_}.cmd` : name_) };
}

function packTarball() {
  const given = option('tarball');
  if (given) return path.resolve(given);
  const packed = run('pack', NPM, ['pack', '--json', '--pack-destination', OUT], { cwd: REPO });
  if (packed.code !== 0) throw new Error(`npm pack failed; see ${packed.log}`);
  return path.join(OUT, JSON.parse(packed.stdout)[0].filename);
}

const REQUIRED = ['package.json', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'bin/cli.js', 'dist/cli/main.js', 'dist/app/diagnose.js', 'catalog/schemas'];
/** Lifecycle scripts npm runs when a registry or tarball package is installed. */
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall'];
const FORBIDDEN = [/^(src|tests|scripts|examples|tasks|docs|coverage|benchmarks|releases|node_modules|\.github|\.syntra|\.claude)\//, /(^|\/)\.env(\.(?!example$)[^/]*)?$/, /\.(pem|key|p12|tgz|log)$/, /(^|\/)\.npmrc$/];

function inspect(tarball) {
  const dir = path.join(WORK, 'unpacked');
  fs.mkdirSync(dir);
  const untar = run('unpack', 'tar', ['-xzf', tarball, '-C', dir]);
  const root = path.join(dir, 'package');
  const files = untar.code === 0 ? Object.keys(hashTree(root)) : [];
  check('package-files', files.length > 0, `${files.length} files in the tarball`);
  const missing = REQUIRED.filter((item) => !files.some((file) => file === item || file.startsWith(`${item}/`)));
  check('package-runtime-files', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : `present: ${REQUIRED.join(', ')}`);
  const unexpected = files.filter((file) => FORBIDDEN.some((pattern) => pattern.test(file)));
  check('package-no-dev-files', unexpected.length === 0, unexpected.length ? `unexpected: ${unexpected.slice(0, 10).join(', ')}` : 'no sources, tests, scripts, examples, docs, env or key files');
  const scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts ?? {};
  const installHooks = INSTALL_SCRIPTS.filter((name) => name in scripts);
  check('package-no-install-scripts', installHooks.length === 0, installHooks.length ? `runs on install: ${installHooks.join(', ')}` : `none of ${INSTALL_SCRIPTS.join(', ')}`);
  const { secretFindings } = require(path.join(REPO, 'dist', 'app', 'release-check.js'));
  const secrets = secretFindings(root, files);
  check('package-no-secrets', secrets.length === 0, secrets.length ? secrets.slice(0, 5).join('; ') : 'secret scan of every packed file: none');
  return root;
}

function firstRun(installed, version) {
  for (const name of ['create-syntra', 'syntra']) {
    const printed = run(`bin-${name}`, installed.bin(name), ['--version'], { shell: process.platform === 'win32' });
    check(`bin-${name}`, printed.code === 0 && printed.stdout.includes(version), `${name} --version: ${printed.stdout.trim() || printed.stderr.trim()}`);
  }
  const { root, env } = sampleProject('first-run');
  const cli = (label, ...args) => run(label, process.execPath, [installed.cli, ...args], { cwd: root, env });
  const init = cli('init', 'init', '--yes');
  check('first-run-init', init.code === 0 && init.stdout.includes('Next steps:'), `init --yes: exit ${init.code}; ${init.log}`);
  const doctor = cli('doctor', 'doctor');
  check('first-run-doctor', doctor.code === 0, doctor.stdout.trim());
  const diagnose = cli('diagnose', 'diagnose', '--json');
  const summary = diagnose.code === 0 ? JSON.parse(diagnose.stdout).summary : null;
  check('first-run-diagnose', summary !== null && summary.fail === 0, `diagnose: ${JSON.stringify(summary)}`);
  const gates = cli('gates', 'gates', 'run', '--json');
  const status = gates.stdout ? Object.fromEntries(JSON.parse(gates.stdout).records.map((record) => [record.gate, record.status])) : {};
  check('first-run-gates', gates.code === 2 && status['gate.build'] === 'PASS' && status['gate.unit-tests'] === 'PASS', `gates run exit ${gates.code} (2 = NOT_VERIFIED: the sample has no linter or coverage tool); ${JSON.stringify(status)}`);
}

function upgrade(previousTarball, installed, version) {
  const previous = consumer('previous', previousTarball);
  if (!check('upgrade-install-previous', previous.result.code === 0, `npm install --ignore-scripts ${path.basename(previousTarball)}: exit ${previous.result.code}`)) return;
  const oldVersion = JSON.parse(fs.readFileSync(path.join(previous.dir, 'node_modules', 'create-syntra', 'package.json'), 'utf8')).version;
  const { root, env } = sampleProject('upgrade');
  const before = hashTree(root);
  const manifestVersion = () => JSON.parse(fs.readFileSync(path.join(root, '.syntra', 'manifest.json'), 'utf8')).toolkitVersion;
  const oldCli = (label, ...args) => run(label, process.execPath, [previous.cli, ...args], { cwd: root, env });
  const newCli = (label, ...args) => run(label, process.execPath, [installed.cli, ...args], { cwd: root, env });

  const setup = oldCli('upgrade-setup-old', 'setup', '--adapter', 'claude-code,codex', '--yes');
  check('upgrade-setup-previous', setup.code === 0 && manifestVersion() === oldVersion, `setup with ${oldVersion}: exit ${setup.code}`);
  const update = newCli('upgrade-update', 'update', '--yes');
  check('upgrade-update', update.code === 0 && manifestVersion() === version, `update to ${version}: exit ${update.code}; manifest toolkitVersion ${manifestVersion()}`);
  check('upgrade-doctor', newCli('upgrade-doctor', 'doctor').code === 0, 'doctor after update: healthy');
  const rollback = newCli('upgrade-rollback', 'rollback');
  check('upgrade-rollback', rollback.code === 0 && manifestVersion() === oldVersion, `rollback: exit ${rollback.code}; manifest back to ${manifestVersion()}`);
  check('upgrade-doctor-after-rollback', oldCli('upgrade-doctor-old', 'doctor').code === 0, `doctor with ${oldVersion} after rollback: healthy`);
  const uninstall = newCli('upgrade-uninstall', 'uninstall');
  const after = hashTree(root);
  const same = JSON.stringify(after) === JSON.stringify(before);
  check('uninstall-restores-project', uninstall.code === 0 && same, `uninstall: exit ${uninstall.code}; project files ${same ? 'identical to' : 'DIFFERENT from'} before the first setup (.syntra/ kept)`);
}

function betaChannel(root, version) {
  const beta = version.replace(/-.*$/, '-beta.1');
  const dir = path.join(WORK, 'beta-src');
  fs.cpSync(root, dir, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'package.json'), `${JSON.stringify({ ...manifest, version: beta }, null, 2)}\n`);
  // --ignore-scripts: the files are already built; this only changes the version.
  const packed = run('pack-beta', NPM, ['pack', '--json', '--ignore-scripts', '--pack-destination', OUT], { cwd: dir });
  if (!check('beta-pack', packed.code === 0, `npm pack ${beta}: exit ${packed.code}`)) return null;
  const tarball = path.join(OUT, JSON.parse(packed.stdout)[0].filename);
  const installed = consumer('beta', tarball);
  const { root: project, env } = sampleProject('beta');
  const cli = (label, ...args) => run(label, process.execPath, [installed.cli, ...args], { cwd: project, env: { ...env, SYNTRA_EXPERIMENTAL: '' } });
  check('beta-version', cli('beta-version', '--version').stdout.includes(`${beta} (beta channel)`), `--version prints ${beta} (beta channel)`);
  const refused = cli('beta-refuses-experimental', 'spec', 'workflow', 'greenfield');
  check('beta-refuses-experimental', refused.code === 1 && refused.stderr.includes('--experimental'), `spec without --experimental: exit ${refused.code}; ${refused.stderr.trim().split('\n')[0]}`);
  const allowed = cli('beta-experimental-opt-in', 'spec', 'workflow', 'greenfield', '--experimental');
  check('beta-experimental-opt-in', allowed.code === 0, `spec with --experimental: exit ${allowed.code}`);
  const supported = cli('beta-supported', 'init', '--yes');
  check('beta-supported-command', supported.code === 0, `init --yes in beta: exit ${supported.code}`);
  return { tarball, sha256: sha256(tarball) };
}

function main() {
  const version = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).version;
  const tarball = packTarball();
  check('pack', fs.existsSync(tarball), `${path.basename(tarball)}, ${fs.statSync(tarball).size} bytes, sha256 ${sha256(tarball)}`);
  const unpacked = inspect(tarball);
  const installed = consumer('consumer', tarball);
  if (check('install-clean', installed.result.code === 0, `npm install --ignore-scripts into an empty directory: exit ${installed.result.code}`)) {
    firstRun(installed, version);
    const previous = option('previous');
    if (previous) upgrade(path.resolve(previous), installed, version);
    else checks.push({ id: 'upgrade', status: 'NOT_VERIFIED', detail: 'no --previous tarball given' });
  }
  const beta = betaChannel(unpacked, version);

  const failed = checks.filter((item) => item.status === 'FAIL').length;
  const lines = [
    `# Package verification: create-syntra ${version}`,
    '',
    `- Date: ${new Date().toISOString()}`,
    `- Platform: ${process.platform} ${process.arch}, Node ${process.version}, npm ${run('npm-version', NPM, ['--version']).stdout.trim()}`,
    `- Tarball: ${path.basename(tarball)} sha256 ${sha256(tarball)}`,
    ...(beta ? [`- Beta tarball: ${path.basename(beta.tarball)} sha256 ${beta.sha256}`] : []),
    `- Result: ${failed ? `${failed} FAIL` : 'all checks passed'}`,
    '',
    '| Check | Status | Detail |',
    '|---|---|---|',
    ...checks.map((item) => `| ${item.id} | ${item.status} | ${String(item.detail).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`),
    '',
    'Logs: logs/ (one file per command, with exit code, stdout and stderr).',
    '',
  ];
  fs.writeFileSync(path.join(OUT, 'evidence.md'), lines.join('\n'));
  process.stdout.write(`\nEvidence: ${path.join(OUT, 'evidence.md')}\n`);
  fs.rmSync(WORK, { recursive: true, force: true });
  process.exitCode = failed ? 1 : 0;
}

main();
