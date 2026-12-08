import { readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { approveFindingsGrowth, writeFindingsBaseline } from '../../../src/app/findings';
import { FINDINGS_BASELINE_PATH } from '../../../src/core/findings';
import { ALLOWED_SIGNERS_PATH } from '../../../src/core/maintainability';
import type { GateOutcome } from '../../../src/quality/engine';
import { FindingsGate, gateById, type GateConfig } from '../../../src/quality';
import type { CommandOutcome } from '../../../src/quality/execute';
import { runCli } from '../../helpers/cli-runner';
import { writeTree } from '../../helpers/fs-tree';
import { gitRepository } from '../../helpers/git-repository';
import { testKey } from '../../helpers/ssh-keys';

const REPORT = '.syntra/reports/findings.sarif';
const REPOSITORY = 'example.com/acme/app';
const definition = gateById('gate.findings')!;
const sink = () => ({ write: (gate: string, name: string) => ({ path: `evidence/${gate}.${name}`, checksum: 'sha256:x' }) });
const run = (root: string, extra: { config?: GateConfig; base?: string; exec?: (command: string) => Promise<CommandOutcome> } = {}): Promise<GateOutcome> =>
  new FindingsGate({ root, config: extra.config ?? {}, evidence: sink(), repository: REPOSITORY, ...(extra.base ? { base: extra.base } : {}), ...(extra.exec ? { exec: extra.exec } : {}) }).run(definition);

type Result = { rule: string; file: string; line: number; level?: string };
const sarif = (results: Result[]) =>
  JSON.stringify({ version: '2.1.0', runs: [{ tool: { driver: { name: 'checker' } }, results: results.map(({ rule, file, line, level }) => ({ ruleId: rule, ...(level ? { level } : {}), message: { text: `${rule} here` }, locations: [{ physicalLocation: { artifactLocation: { uri: file }, region: { startLine: line } } }] })) }] });

/** 400 lines, each a distinct call that the checker flags. */
const SOURCE = Array.from({ length: 400 }, (_, index) => `    repository.find(${index});`).join('\n');
const OLD: Result[] = Array.from({ length: 400 }, (_, index) => ({ rule: 'BE-01', file: 'src/Service.java', line: index + 1 }));

function expectOutcome(outcome: GateOutcome, status: string, fragment: string): void {
  expect(outcome.status, outcome.reason ?? undefined).toBe(status);
  expect(outcome.reason).toContain(fragment);
}

/** A project with 400 existing findings recorded in the baseline. */
function adoptedTree(): string {
  const root = writeTree({ 'src/Service.java': `${SOURCE}\n`, [REPORT]: sarif(OLD) });
  expect(writeFindingsBaseline(root)).toMatchObject({ state: 'written', before: 0, after: 400, added: 400, removed: 0 });
  return root;
}

const write = (root: string, path: string, content: string) => writeFileSync(join(root, path), content);

describe('gate.findings', () => {
  it('should be an opt-in, built-in static-analysis gate', () => {
    expect(definition).toMatchObject({ category: 'static-analysis', support: 'built-in' });
  });

  it('should pass with 400 accepted findings and fail on one new finding, naming file:line', async () => {
    const root = adoptedTree();
    expectOutcome(await run(root), 'PASS', '400 finding(s) in 1 report(s): 0 new, 0 more severe, 400 accepted, 0 fixed');

    write(root, 'src/Service.java', `${SOURCE}\n    repository.save(x);\n`);
    write(root, REPORT, sarif([...OLD, { rule: 'BE-01', file: 'src/Service.java', line: 401 }]));
    expectOutcome(await run(root), 'FAIL', 'new: src/Service.java:401 [BE-01] BE-01 here');
  });

  it('should not report moved or re-indented lines as new', async () => {
    const root = adoptedTree();
    const shifted = `// header\n\n${SOURCE.replace(/^ {4}/gm, '\t')}\n`;
    write(root, 'src/Service.java', shifted);
    write(root, REPORT, sarif(OLD.map((item) => ({ ...item, line: item.line + 2 }))));

    expectOutcome(await run(root), 'PASS', '0 new, 0 more severe, 400 accepted');
  });

  it('should fail when an accepted finding becomes more severe', async () => {
    const root = adoptedTree();
    write(root, REPORT, sarif(OLD.map((item, index) => (index === 7 ? { ...item, level: 'error' } : item))));

    expectOutcome(await run(root), 'FAIL', 'worsened: src/Service.java:8 [BE-01] warning -> error');
  });

  it('should be NOT_VERIFIED, never PASS, for a missing or broken report or baseline', async () => {
    expectOutcome(await run(writeTree({ 'a.ts': '' })), 'NOT_VERIFIED', `${REPORT} not found`);
    expectOutcome(await run(writeTree({ [REPORT]: '{"version":"2.1.0"' })), 'NOT_VERIFIED', 'is not a SARIF 2.1.0 report this gate reads: not JSON');
    expectOutcome(await run(writeTree({ [REPORT]: sarif([]), [FINDINGS_BASELINE_PATH]: '{"findings":[]}' })), 'NOT_VERIFIED', 'must be { "version": 1');
  });

  it('should note fixed findings and drop them when the baseline is refreshed', async () => {
    const root = adoptedTree();
    write(root, REPORT, sarif(OLD.slice(0, 390)));
    expectOutcome(await run(root), 'PASS', '10 fixed; run gates findings baseline');

    expect(writeFindingsBaseline(root)).toMatchObject({ state: 'written', before: 400, after: 390, added: 0, removed: 10 });
    const saved = JSON.parse(readFileSync(join(root, FINDINGS_BASELINE_PATH), 'utf8')) as { version: number; findings: unknown[] };
    expect(saved).toMatchObject({ version: 1, findings: expect.any(Array) as unknown });
    expect(saved.findings).toHaveLength(390);
  });

  it('should run the configured tool, accept its non-zero exit and refuse a report it did not write', async () => {
    const root = writeTree({ 'src/a.ts': 'x\n', [REPORT]: sarif([]) });
    const config: GateConfig = { gates: { 'gate.findings': { command: 'node tools/checker.mjs', artifact: REPORT } } };
    const writes = (exitCode: number) => (): Promise<CommandOutcome> => {
      write(root, REPORT, sarif([{ rule: 'R', file: 'src/a.ts', line: 1 }]));
      return Promise.resolve({ exitCode, output: '1 finding', interrupted: null, error: null, truncated: false });
    };

    expectOutcome(await run(root, { config, exec: writes(1) }), 'FAIL', 'new: src/a.ts:1 [R]');
    const stale = writeTree({ [REPORT]: sarif([]) });
    const old = new Date(Date.now() - 60_000);
    utimesSync(join(stale, REPORT), old, old);
    const silent = (): Promise<CommandOutcome> => Promise.resolve({ exitCode: 0, output: '', interrupted: null, error: null, truncated: false });
    expectOutcome(await run(stale, { config, exec: silent }), 'NOT_VERIFIED', 'was not updated by the configured command');
    const missing = (): Promise<CommandOutcome> => Promise.resolve({ exitCode: 127, output: 'not found', interrupted: null, error: null, truncated: false });
    expectOutcome(await run(root, { config, exec: missing }), 'NOT_VERIFIED', 'command not found');
  });
});

describe('gate.findings baseline growth', () => {
  const OWNER = testKey('owner');
  const STRANGER = testKey('stranger');

  /** `main` adopted the gate with 400 accepted findings and the owner's key; work goes on in `change`. */
  function adoptedRepository() {
    const repo = gitRepository({ 'src/Service.java': `${SOURCE}\n`, '.gitignore': '.syntra/reports/\n', [ALLOWED_SIGNERS_PATH]: OWNER.signer('owner') }, 'findings-');
    repo.write(REPORT, sarif(OLD));
    writeFindingsBaseline(repo.root);
    repo.commit('adopt findings gate');
    repo.git('checkout', '-q', '-b', 'change');
    return repo;
  }

  /** The change adds a flagged line and accepts it in the baseline, then commits. */
  function acceptNewFinding(repo: ReturnType<typeof adoptedRepository>) {
    repo.write('src/Service.java', `${SOURCE}\n    repository.save(x);\n`);
    repo.write(REPORT, sarif([...OLD, { rule: 'BE-01', file: 'src/Service.java', line: 401 }]));
    writeFindingsBaseline(repo.root);
    repo.commit('accept a new finding');
  }

  const approve = (root: string, key = OWNER, by = 'owner') => approveFindingsGrowth(root, { base: 'main', by, key: key.privateKey, reason: 'reviewed the new finding and accept it for now', repository: REPOSITORY });

  it('should pass against the base when nothing was added, and when findings were only removed', async () => {
    const repo = adoptedRepository();
    expectOutcome(await run(repo.root, { base: 'main' }), 'PASS', '0 baseline change(s) against main');

    repo.write(REPORT, sarif(OLD.slice(1)));
    writeFindingsBaseline(repo.root);
    repo.commit('fix one');
    expectOutcome(await run(repo.root, { base: 'main' }), 'PASS', '0 baseline change(s) against main');
  });

  it('should fail on baseline growth without a signed approval, and pass with the owner\'s signature', async () => {
    const repo = adoptedRepository();
    acceptNewFinding(repo);
    expectOutcome(await run(repo.root, { base: 'main' }), 'FAIL', 'finding added sha256:');

    const signed = approve(repo.root);
    expect(signed).toMatchObject({ state: 'signed', payload: { kind: 'change', items: 1 } });
    repo.commit('approval');
    expectOutcome(await run(repo.root, { base: 'main' }), 'PASS', '1 baseline change(s) against main, approved');
  });

  it('should not count a signature from a key the base does not list, nor a signer the change adds', async () => {
    const repo = adoptedRepository();
    acceptNewFinding(repo);
    repo.write(ALLOWED_SIGNERS_PATH, `${OWNER.signer('owner')}${STRANGER.signer('stranger')}`);
    repo.commit('add stranger');
    expect(approve(repo.root, STRANGER, 'stranger')).toMatchObject({ state: 'signed' });
    repo.commit('approval');

    const outcome = await run(repo.root, { base: 'main' });
    expectOutcome(outcome, 'FAIL', 'signer added stranger');
    expect(outcome.reason).toContain('does not verify for stranger');
  });

  it('should void an approval when the change goes on after it', async () => {
    const repo = adoptedRepository();
    acceptNewFinding(repo);
    approve(repo.root);
    repo.commit('approval');
    repo.write('src/Other.java', 'class Other {}\n');
    repo.commit('more work');

    expectOutcome(await run(repo.root, { base: 'main' }), 'FAIL', 'the candidate has other changes since');
  });

  it('should drive check, baseline and approve from the CLI', async () => {
    const repo = adoptedRepository();
    repo.write('src/Service.java', `${SOURCE}\n    repository.save(x);\n`);
    repo.write(REPORT, sarif([...OLD, { rule: 'BE-01', file: 'src/Service.java', line: 401 }]));

    const failing = await runCli(repo.root, ['gates', 'findings', 'check']);
    expect(failing.code).toBe(1);
    expect(failing.out).toContain('new: src/Service.java:401 [BE-01]');

    const written = await runCli(repo.root, ['gates', 'findings', 'baseline']);
    expect(written).toMatchObject({ code: 0, out: expect.stringContaining('400 → 401 findings (1 added, 0 removed)') as unknown });
    repo.commit('accept');
    const growth = await runCli(repo.root, ['gates', 'findings', 'check', '--base', 'main', '--repository', REPOSITORY]);
    expect(growth.code).toBe(1);
    expect(growth.out).toContain('gates findings approve --base main');

    const refused = await runCli(repo.root, ['gates', 'findings', 'approve', '--base', 'main', '--by', 'owner', '--key', OWNER.privateKey, '--reason', 'ok']);
    expect(refused).toMatchObject({ code: 1, out: expect.stringContaining('approving needs --reason') as unknown });
    const signed = await runCli(repo.root, ['gates', 'findings', 'approve', '--base', 'main', '--by', 'owner', '--key', OWNER.privateKey, '--reason', 'reviewed the new finding and accept it', '--repository', REPOSITORY]);
    expect(signed).toMatchObject({ code: 0, out: expect.stringContaining('Signed .syntra/approvals/') as unknown });
    repo.commit('approval');
    expect((await runCli(repo.root, ['gates', 'findings', 'check', '--base', 'main', '--repository', REPOSITORY])).code).toBe(0);
  });
});
