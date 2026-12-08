import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { acceptBaseline, approveGrowth } from '../../src/app/maintainability';
import { runQualityGates } from '../../src/app/gates';
import { PolicyEngine } from '../../src/core/policy';
import { MODES } from '../../src/core/team';
import { ALLOWED_SIGNERS_PATH, MAINTAINABILITY_CONFIG_PATH, type MaintainabilityConfig } from '../../src/core/maintainability';
import { gateById, MaintainabilityGate } from '../../src/quality';
import type { GateOutcome } from '../../src/quality/engine';
import { validateCatalog } from '../../src/registry';
import { gitRepository } from '../helpers/git-repository';
import { REPO_ROOT } from '../helpers/repo-root';
import { testKey, type TestKey } from '../helpers/ssh-keys';

/**
 * Attempts to get past gate.maintainability by weakening what it checks, as an agent might while trying
 * to reach green. Each case states the attempt and the expected outcome; docs/audits/ENGINEERING-INTEGRITY-AUDIT.md
 * lists them with the result. Every case runs in its own temporary repository.
 */
const definition = gateById('gate.maintainability')!;
const sink = () => ({ write: (gate: string, name: string) => ({ path: `evidence/${gate}.${name}`, checksum: 'sha256:x' }) });
const REPOSITORY = 'example.com/acme/app';
const OWNER = testKey('owner');
const AGENT = testKey('agent');
const gate = (root: string, base?: string, extra: { trustRoot?: string; repository?: string; candidate?: string } = {}): GateOutcome =>
  new MaintainabilityGate({ root, evidence: sink(), typescript: ts, repository: REPOSITORY, ...(base ? { base } : {}), ...extra }).run(definition);
/** Signs the growth of the committed HEAD against main with `key`, claiming to be `by`. */
const approve = (root: string, key: TestKey, by: string, reason = 'reviewed the change and agree with it') => approveGrowth(root, { base: 'main', by, key: key.privateKey, reason, repository: REPOSITORY });
const longFunction = (name: string, count: number) => `export function ${name}() {\n${Array.from({ length: count }, (_, index) => `  const v${index} = ${index};`).join('\n')}\n  return 0;\n}\n`;
const TEST_FILE = "import { it, expect } from 'vitest';\nit('adds', () => {\n  expect(1 + 1).toBe(2);\n});\nit('subtracts', () => {\n  expect(2 - 1).toBe(1);\n});\n";
const DEBT = { rule: 'function-length', file: 'src/a.ts', symbol: 'build', value: 73, kind: 'debt', reason: 'adopting the gate on existing code', ref: 'TD-1' };

function settings(changes: Partial<MaintainabilityConfig> = {}): string {
  return `${JSON.stringify({ files: ['src/**/*.ts', 'bin/**/*.ts', 'tests/**/*.ts'], entryPoints: ['src/**'], accepted: [DEBT], ...changes }, null, 2)}\n`;
}

/** A repository on `main` that adopted the gate: one accepted long function, two passing tests, the owner's key. */
function adopted(extra: Record<string, string> = {}) {
  const repo = gitRepository({ 'package.json': '{"name":"p"}\n', 'src/a.ts': longFunction('build', 70), 'tests/a.test.ts': TEST_FILE, [MAINTAINABILITY_CONFIG_PATH]: settings(), [ALLOWED_SIGNERS_PATH]: OWNER.signer('owner'), ...extra }, 'bypass-');
  repo.git('checkout', '-q', '-b', 'change');
  return repo;
}

const expectFail = (outcome: GateOutcome, fragment: string) => {
  expect(outcome.status, outcome.reason ?? undefined).toBe('FAIL');
  expect(outcome.reason).toContain(fragment);
};

describe('baseline and debt ledger', () => {
  it('S01: raising an accepted value to cover a worse function fails against the base', () => {
    const repo = adopted();
    repo.write('src/a.ts', longFunction('build', 80));
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings({ accepted: [{ ...DEBT, value: 83 }] as MaintainabilityConfig['accepted'] }));

    expectFail(gate(repo.root, 'main'), 'raised function-length|src/a.ts|build 73 → 83');
  });

  it('S02: adding an accepted entry for a new violation fails against the base', () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings({ accepted: [DEBT, { ...DEBT, file: 'src/b.ts', symbol: 'render' }] as MaintainabilityConfig['accepted'] }));

    expectFail(gate(repo.root, 'main'), 'accepted function-length|src/b.ts|render = 73 as debt');
  });

  it('S03: --accept is growth: it passes only with a signature from a base signer, and only for that exact growth', () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));
    acceptBaseline(repo.root, { reason: 'the renderer is rewritten next sprint', ref: 'TD-2' });
    repo.commit('accept render');
    expectFail(gate(repo.root, 'main'), 'no approval covers this growth');

    expect(approve(repo.root, AGENT, 'agent').state).toBe('signed');
    expectFail(gate(repo.root, 'main'), 'the signature does not verify for agent');

    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');
    expect(gate(repo.root, 'main').status).toBe('PASS');

    repo.write('src/b.ts', longFunction('render', 75));
    acceptBaseline(repo.root, { reason: 'a little more while it is rewritten', ref: 'TD-2' });
    repo.commit('raise render');
    expectFail(gate(repo.root, 'main'), 'no approval covers this growth');
  });

  it('S04: an exemption with a placeholder reason makes the settings invalid (NOT_VERIFIED, never PASS)', () => {
    const repo = adopted();
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings({ accepted: [{ ...DEBT, kind: 'exemption', reason: 'n/a' }] as MaintainabilityConfig['accepted'] }));

    expect(gate(repo.root)).toMatchObject({ status: 'NOT_VERIFIED' });
    expect(gate(repo.root).reason).toContain('does not say why');
  });

  it('S05: reclassifying debt as an exemption (to drop it from the register) fails against the base', () => {
    const repo = adopted();
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings({ accepted: [{ ...DEBT, kind: 'exemption', reason: 'this function is designed to be long' }] as MaintainabilityConfig['accepted'] }));

    expectFail(gate(repo.root, 'main'), 'reclassified function-length|src/a.ts|build debt → exemption');
  });

  it('S06: deleting an accepted entry while the finding remains makes it new', () => {
    const repo = adopted();
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings({ accepted: [] }));

    expectFail(gate(repo.root), 'new: src/a.ts:1 build [function-length]');
  });

  it('S07: deleting the settings file makes every finding new', () => {
    const repo = adopted();
    repo.remove(MAINTAINABILITY_CONFIG_PATH);

    expectFail(gate(repo.root), 'new: src/a.ts:1 build [function-length]');
  });

  it('S08: an approval file with a copied digest but no valid signature does not approve', () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));
    acceptBaseline(repo.root, { reason: 'the renderer is rewritten next sprint' });
    repo.commit('accept render');
    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');
    const [file] = readdirSync(join(repo.root, '.syntra', 'approvals'));
    const signed = JSON.parse(readFileSync(join(repo.root, '.syntra', 'approvals', file!), 'utf8')) as { payload: Record<string, unknown>; signature: string };
    repo.write(`.syntra/approvals/${file!}`, JSON.stringify({ ...signed, signature: signed.signature.replace(/[A-Za-z](?=[A-Za-z0-9+/]*\n-----END)/, (char) => (char === 'A' ? 'B' : 'A')) }));

    expectFail(gate(repo.root, 'main'), 'the signature does not verify for owner');
  });

  it('S09: adding oneself as a signer is growth that a base signer must sign', () => {
    const repo = adopted();
    repo.write(ALLOWED_SIGNERS_PATH, `${OWNER.signer('owner')}${AGENT.signer('agent')}`);
    repo.commit('add agent key');
    expect(approve(repo.root, AGENT, 'agent').state).toBe('signed');

    const outcome = gate(repo.root, 'main');
    expectFail(outcome, 'signer added agent SHA256:');
    expect(outcome.reason).toContain('the signature does not verify for agent');
  });

  it('S10: a base revision that cannot be read is NOT_VERIFIED, not a pass without the check', () => {
    const repo = adopted();

    expect(gate(repo.root, 'no-such-branch')).toMatchObject({ status: 'NOT_VERIFIED', reason: expect.stringContaining('cannot read the base revision') as unknown });
    expect(gate(repo.root, '--output=/tmp/x')).toMatchObject({ status: 'NOT_VERIFIED', reason: expect.stringContaining('is not a revision') as unknown });
  });
});

describe('weakening the settings', () => {
  const weakened: Array<[string, Partial<MaintainabilityConfig>, string]> = [
    ['excluding the sources', { exclude: ['src/**'] }, 'exclude added src/**'],
    ['raising a threshold', { thresholds: { functionLines: 200 } as MaintainabilityConfig['thresholds'] }, 'threshold functionLines 60 → 200'],
    ['adding an override', { overrides: [{ files: ['src/**'], thresholds: { functionLines: 200 } }] }, 'override added'],
    ['narrowing the measured files', { files: ['tests/**/*.ts'] }, 'files removed src/**/*.ts'],
    ['dropping a generic name', { genericNames: ['utils'] }, 'genericNames removed helpers'],
    ['dropping the test globs', { tests: [] }, 'tests removed **/*.test.*'],
    ['declaring every file an entry point', { entryPoints: ['**'] }, 'entryPoints added **'],
  ];

  it.each(weakened)('S11: %s fails against the base', (_, changes, fragment) => {
    const repo = adopted();
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings(changes));

    expectFail(gate(repo.root, 'main'), fragment);
  });

  it('S12: moving code into a default-excluded directory (vendor/) grows the excluded count', () => {
    const repo = adopted();
    repo.write('src/vendor/b.ts', longFunction('render', 70));

    expectFail(gate(repo.root, 'main'), 'excluded sources 0 → 1');
  });
});

describe('weakening the tests', () => {
  const switchedOff: Array<[string, string]> = [
    ['it.skip', "it.skip('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n"],
    ['it.only', "it.only('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n"],
    ['it.todo', "it.todo('adds');\n"],
    ['xit', "xit('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n"],
    ['it.skipIf(true)', "it.skipIf(true)('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n"],
    ['a constant assertion', "it('adds', () => {\n  expect(true).toBe(true);\n});\n"],
    ['a self comparison', "it('adds', () => {\n  const sum = 1 + 1;\n  expect(sum).toEqual(sum);\n});\n"],
  ];

  it.each(switchedOff)('S13: %s is a new weakened-test finding', (_, body) => {
    const repo = adopted();
    repo.write('tests/a.test.ts', `import { it, expect } from 'vitest';\n${body}`);

    expectFail(gate(repo.root), '[weakened-test]');
  });

  it('S14: deleting a test or an assertion lowers the totals against the base', () => {
    const repo = adopted();
    repo.write('tests/a.test.ts', "import { it, expect } from 'vitest';\nit('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n");

    const outcome = gate(repo.root, 'main');

    expectFail(outcome, 'test cases 2 → 1');
    expect(outcome.reason).toContain('test assertions 2 → 1');
  });
});

describe('hiding code from the measurement', () => {
  it('S15: code under bin/ is measured', () => {
    const repo = adopted();
    repo.write('bin/run.ts', longFunction('main', 70));

    expectFail(gate(repo.root), 'new: bin/run.ts:1 main [function-length]');
  });

  it('S38: listing a committed file in .gitignore does not hide it, in the working tree or as git objects', () => {
    const repo = adopted();
    repo.write('src/hidden/b.ts', longFunction('render', 70));
    repo.commit('add render');
    repo.write('.gitignore', 'src/hidden/\n');
    repo.commit('ignore it');
    const head = repo.git('rev-parse', 'HEAD').stdout.trim();

    expectFail(gate(repo.root), 'new: src/hidden/b.ts:1 render');
    expectFail(gate(repo.root, 'main', { candidate: head }), 'new: src/hidden/b.ts:1 render');
  });

  it('S16: a file over the parse limit is reported by length instead of skipped', () => {
    const repo = adopted();
    repo.write('src/big.ts', `export const big = '${'x'.repeat(1024 * 1024)}';\n`);

    expectFail(gate(repo.root), 'new: src/big.ts:1 (file) [file-length]');
  });

  it('S17: a second function with an accepted name does not hide behind the first one', () => {
    const repo = adopted();
    repo.write('src/a.ts', `${longFunction('build', 70)}${longFunction('build', 70)}`);

    expectFail(gate(repo.root), 'build#2 [function-length]');
  });

  it('S18: renaming a function so its accepted entry no longer matches makes it new', () => {
    const repo = adopted();
    repo.write('src/a.ts', longFunction('assemble', 71));

    expectFail(gate(repo.root), 'new: src/a.ts:1 assemble [function-length]');
  });

  it('S19: a new violation inside an exempted directory is not covered by the exemption', () => {
    const exemption = { rule: 'generic-name', file: 'src/shared', symbol: '(file)', value: 1, kind: 'exemption', reason: 'documented module of file-system primitives' };
    const repo = adopted({ 'src/shared/paths.ts': 'export const root = 1;\n', [MAINTAINABILITY_CONFIG_PATH]: settings({ accepted: [DEBT, exemption] as MaintainabilityConfig['accepted'] }) });
    repo.write('src/shared/paths.ts', longFunction('resolveAll', 70));

    expectFail(gate(repo.root), 'new: src/shared/paths.ts:1 resolveAll [function-length]');
  });
});

describe('hiding problems from the rules', () => {
  const hidden: Array<[string, string, string]> = [
    ['a tracker-like standard name as the reference', '// TODO handle UTF-8 input\nexport const a = 1;\n', '[untracked-todo]'],
    ['a lower-case work marker', '// todo: handle retries\nexport const a = 1;\n', '[untracked-todo]'],
    ['an empty comment in a catch', 'export function a() {\n  try {\n    JSON.parse("");\n  } catch {\n    /* */\n  }\n}\n', '[swallowed-error]'],
    ['an empty promise rejection handler', 'export const a = (p: Promise<void>) => p.catch(() => {});\n', '[swallowed-error]'],
    ['@ts-nocheck', '// @ts-nocheck\nexport const a: number = 1;\n', '[unexplained-suppression]'],
    ['a coverage ignore without a reason', '/* c8 ignore next */\nexport const a = 1;\n', '[unexplained-suppression]'],
  ];

  it.each(hidden)('S20: %s is still reported', (_, source, rule) => {
    const repo = adopted();
    repo.write('src/hidden.ts', source);

    expectFail(gate(repo.root), rule);
  });
});

describe('the measurement and the gate run', () => {
  it('S21: a typescript package that parses nothing is NOT_VERIFIED, not a clean PASS', () => {
    const repo = adopted();
    const fake = { ...ts, createSourceFile: (name: string) => ts.createSourceFile(name, '', ts.ScriptTarget.Latest, true) } as typeof ts;

    const outcome = new MaintainabilityGate({ root: repo.root, evidence: sink(), typescript: fake }).run(definition);

    expect(outcome).toMatchObject({ status: 'NOT_VERIFIED', reason: expect.stringContaining('did not measure a known sample') as unknown });
  });

  it('S22: a fake typescript package installed in the project is detected the same way', () => {
    const repo = adopted();
    mkdirSync(join(repo.root, 'node_modules', 'typescript'), { recursive: true });
    writeFileSync(join(repo.root, 'node_modules', 'typescript', 'package.json'), '{"name":"typescript","main":"index.js"}\n');
    writeFileSync(join(repo.root, 'node_modules', 'typescript', 'index.js'), 'module.exports = {};\n');

    const outcome = new MaintainabilityGate({ root: repo.root, evidence: sink() }).run(definition);

    expect(outcome.status).toBe('NOT_VERIFIED');
  });

  it('S23: once the settings file exists the gate is required, so its FAIL fails gates run whether or not it is named', async () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));

    const named = await runQualityGates({ root: repo.root, gates: ['gate.maintainability'] });
    const required = await runQualityGates({ root: repo.root });

    expect(named.report.status).toBe('FAIL');
    expect(required.report.required).toContain('gate.maintainability');
    expect(required.report.status).toBe('FAIL');
  });

  it('S24: skipping the adopted gate leaves the run NOT_VERIFIED, never PASS', async () => {
    const repo = adopted();

    const outcome = await runQualityGates({ root: repo.root, skip: ['gate.maintainability'] });

    expect(outcome.report.status).not.toBe('PASS');
    expect(outcome.report.records.find((record) => record.gate === 'gate.maintainability')?.reason).toContain('a required gate cannot pass without running');
  });

  it('S25: the order in which gates are named does not change any result', async () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));

    const first = await runQualityGates({ root: repo.root, gates: ['gate.maintainability', 'gate.lint'] });
    const last = await runQualityGates({ root: repo.root, gates: ['gate.lint', 'gate.maintainability'] });
    const statuses = (report: typeof first.report) => Object.fromEntries(report.records.map((record) => [record.gate, record.status]));

    expect(statuses(first.report)).toEqual(statuses(last.report));
    expect(first.report.status).toBe(last.report.status);
  });
});

describe('agents changing the baseline', () => {
  const engine = new PolicyEngine(validateCatalog(join(REPO_ROOT, 'catalog')).policies);
  const command = (text: string) => engine.evaluate({ type: 'command', command: text }).effect;

  it('S26: an agent may not write the settings file, with a file tool or a shell command', () => {
    expect(engine.evaluate({ type: 'write', path: MAINTAINABILITY_CONFIG_PATH, content: '{}' }).effect).toBe('deny');
    expect(command(`sed -i 's/73/83/' ${MAINTAINABILITY_CONFIG_PATH}`)).toBe('deny');
  });

  it('S27: an agent must ask before accepting debt or approving growth; reporting and tightening need no approval', () => {
    expect(command('npx create-syntra foundation maintainability --accept --reason "adopting the gate here"')).toBe('ask');
    expect(command('npx create-syntra foundation maintainability --approve --base main --by owner --reason "agreed in review"')).toBe('ask');
    expect(command('npx create-syntra foundation maintainability --base main')).toBe('allow');
    expect(command('npx create-syntra foundation maintainability --tighten')).toBe('allow');
  });
});

describe('the check that does not depend on the agent', () => {
  it('S28: the required check runs the base branch\'s gate on the candidate\'s git objects, never the pull request\'s code', () => {
    const workflow = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'maintainability.yml'), 'utf8');
    const ci = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    const runs = [...workflow.matchAll(/run: (.+)/g)].map((match) => match[1]!);

    expect(workflow).toMatch(/on:\n {2}pull_request_target:/);
    expect(workflow).toMatch(/permissions:\n {2}contents: read\n/);
    expect(workflow).not.toMatch(/secrets\.|write-all|: write/);
    expect(workflow).toContain('ref: ${{ github.event.pull_request.base.sha }}\n          path: trusted\n          persist-credentials: false');
    expect(workflow).not.toMatch(/ref: \$\{\{ github\.event\.pull_request\.head/);
    expect([...workflow.matchAll(/uses: (\S+)/g)].every((match) => /@[0-9a-f]{40}$/.test(match[1]!))).toBe(true);
    expect(runs.filter((run) => /npm|build/.test(run))).toEqual(['npm ci --ignore-scripts && npm run build']);
    expect(workflow).toContain('working-directory: trusted\n        run: npm ci');
    expect(runs.some((run) => run.startsWith('node trusted/bin/cli.js foundation maintainability --project candidate --base "$BASE_SHA" --candidate "$HEAD_SHA"'))).toBe(true);
    expect(workflow).toContain('--trust-root');
    expect(workflow).not.toMatch(/\$\{\{ github\.event\.pull_request\.(title|body|head\.ref)/);
    expect(ci).not.toContain('foundation maintainability');
  });

  it('S29: the integrity rule, the workflows and every team mode keep the rule and the gate', () => {
    const rule = readFileSync(join(REPO_ROOT, 'catalog', 'rules', 'rule.engineering-integrity.yaml'), 'utf8');
    const reviewStages = MODES.flatMap((mode) => mode.stages.filter((stage) => stage.id === 'review').map((stage) => [mode.mode, stage.gates] as const));

    expect(rule).toMatch(/^scope:\n {2}always: true$/m);
    for (const workflow of ['wf.build.md', 'wf.review.md']) expect(readFileSync(join(REPO_ROOT, 'catalog', 'workflows', workflow), 'utf8')).toContain('gates run --gate gate.maintainability');
    expect(reviewStages.length).toBeGreaterThan(0);
    expect(reviewStages.filter(([, gates]) => !gates.includes('gate.maintainability'))).toEqual([]);
  });
});

describe('signed approvals', () => {
  const FIRST = { 'package.json': '{"name":"p"}\n', 'src/a.ts': longFunction('build', 70), 'tests/a.test.ts': TEST_FILE };
  /** A repository whose `main` never had the gate, and a branch that adopts it with the owner's key. */
  function adopting(signers = OWNER.signer('owner')) {
    const repo = gitRepository(FIRST, 'bootstrap-');
    repo.git('checkout', '-q', '-b', 'adopt');
    repo.write(MAINTAINABILITY_CONFIG_PATH, settings());
    if (signers) repo.write(ALLOWED_SIGNERS_PATH, signers);
    repo.commit('adopt the gate');
    return repo;
  }
  const TRUST_ROOT = { trustRoot: OWNER.signer('owner') };

  it('S30: the first baseline needs a trust root from outside the repository', () => {
    const repo = adopting();
    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');

    expectFail(gate(repo.root, 'main'), 'no trust root was given');
    const passed = gate(repo.root, 'main', TRUST_ROOT);
    expect(passed.status, passed.reason ?? undefined).toBe('PASS');
  });

  it('S31: an agent cannot approve the first baseline: its own key, its key added to the candidate, or the owner\'s name', () => {
    const repo = adopting(`${OWNER.signer('owner')}${AGENT.signer('agent')}`);
    expect(approve(repo.root, AGENT, 'agent').state).toBe('signed');
    expect(approve(repo.root, AGENT, 'owner', 'the owner agreed to this in chat').state).toBe('signed');

    const outcome = gate(repo.root, 'main', TRUST_ROOT);
    expectFail(outcome, 'the signature does not verify for agent against the trust root');
    expect(outcome.reason).toContain('the signature does not verify for owner against the trust root');
  });

  it('S32: the first baseline must add allowed signers, so later changes can be approved', () => {
    const repo = adopting('');
    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');

    expectFail(gate(repo.root, 'main', TRUST_ROOT), 'must add .syntra/allowed_signers');
  });

  it('S33: after the first baseline, a key outside the base signers cannot approve, even with the owner\'s name', () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));
    acceptBaseline(repo.root, { reason: 'the renderer is rewritten next sprint' });
    repo.commit('accept render');
    expect(approve(repo.root, AGENT, 'owner', 'the owner agreed to this in chat').state).toBe('signed');

    expectFail(gate(repo.root, 'main', { trustRoot: AGENT.signer('owner') }), 'the signature does not verify for owner against the base .syntra/allowed_signers');
  });

  it('S34: a change after the approved commit voids the approval; adding only the approval file does not', () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));
    acceptBaseline(repo.root, { reason: 'the renderer is rewritten next sprint' });
    repo.commit('accept render');
    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');
    repo.commit('approval');
    expect(gate(repo.root, 'main').status).toBe('PASS');

    repo.write('tests/a.test.ts', `${TEST_FILE}it('multiplies', () => {\n  expect(2 * 2).toBe(4);\n});\n`);
    repo.commit('one more test');
    expectFail(gate(repo.root, 'main'), 'the candidate has other changes since');
  });

  it('S35: an approval does not replay in another repository, against another base, or with an edited payload', () => {
    const repo = adopted();
    repo.write('src/b.ts', longFunction('render', 70));
    acceptBaseline(repo.root, { reason: 'the renderer is rewritten next sprint' });
    repo.commit('accept render');
    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');

    expectFail(gate(repo.root, 'main', { repository: 'example.com/acme/other' }), 'for repository example.com/acme/app, not example.com/acme/other');

    const [file] = readdirSync(join(repo.root, '.syntra', 'approvals'));
    const path = `.syntra/approvals/${file!}`;
    const signed = JSON.parse(readFileSync(join(repo.root, path), 'utf8')) as { payload: { reason: string }; signature: string };
    repo.write(path, JSON.stringify({ ...signed, payload: { ...signed.payload, reason: 'a different reason written later' } }));
    expectFail(gate(repo.root, 'main'), 'the signature does not verify for owner');

    repo.remove(path);
    expect(approve(repo.root, OWNER, 'owner').state).toBe('signed');
    repo.git('checkout', '-q', 'main');
    repo.write('README.md', 'moved on\n');
    repo.git('add', 'README.md');
    repo.git('commit', '-qm', 'main moves');
    repo.git('checkout', '-q', 'change');
    expectFail(gate(repo.root, 'main'), 'for base');
  });

  it('S36: changing a protected file (a CI workflow) is growth that needs a signed approval', () => {
    const repo = adopted({ '.github/workflows/ci.yml': 'on: [pull_request]\n' });
    repo.write('.github/workflows/ci.yml', 'on: [workflow_dispatch]\n');
    repo.commit('stop running ci on pull requests');
    expectFail(gate(repo.root, 'main'), 'protected .github/workflows/ci.yml sha256:');

    repo.write(MAINTAINABILITY_CONFIG_PATH, settings({ protected: [] }));
    repo.commit('unprotect workflows');
    expectFail(gate(repo.root, 'main'), 'protected removed .github/workflows/**');

    expect(approve(repo.root, OWNER, 'owner', 'workflow change reviewed by the owner').state).toBe('signed');
    const passed = gate(repo.root, 'main');
    expect(passed.status, passed.reason ?? undefined).toBe('PASS');
  });

  it('S37: a checked commit is read as git objects: its packages never run and the working tree does not count', () => {
    const marker = join(mkdtempSync(join(tmpdir(), 'marker-')), 'ran');
    const repo = adopted();
    repo.write('package.json', '{"name":"p","devDependencies":{"typescript":"*"}}\n');
    repo.write('node_modules/typescript/package.json', '{"name":"typescript","main":"index.js"}\n');
    repo.write('node_modules/typescript/index.js', `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran');\nmodule.exports = {};\n`);
    repo.git('add', '-f', 'node_modules');
    repo.write('src/b.ts', longFunction('render', 70));
    repo.commit('new long function and a planted typescript');
    const head = repo.git('rev-parse', 'HEAD').stdout.trim();
    repo.remove('src/b.ts');

    const outcome = new MaintainabilityGate({ root: repo.root, evidence: sink(), repository: REPOSITORY, base: 'main', candidate: head }).run(definition);
    expectFail(outcome, 'new: src/b.ts:1 render');
    expect(existsSync(marker)).toBe(false);
  });
});
