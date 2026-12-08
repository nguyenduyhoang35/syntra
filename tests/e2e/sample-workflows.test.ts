import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hashTree } from '../helpers/fs-tree';
import { REPO_ROOT } from '../helpers/repo-root';

/**
 * The engineering workflows of docs/guides/workflows.md on examples/orders-api, through bin/cli.js.
 * The agent's part (writing a test, a fix, a spec) is played by the test with fixed edits; what is
 * checked is what Syntra does around it: analysis without writes, the spec chain, regression gates.
 */
const CLI = join(REPO_ROOT, 'bin', 'cli.js');
const SAMPLE = join(REPO_ROOT, 'examples', 'orders-api');

function sampleProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'orders-api-'));
  cpSync(SAMPLE, root, { recursive: true });
  writeFileSync(join(root, '.gitconfig'), '');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'sample');
  return root;
}

function git(root: string, ...args: string[]) {
  return spawnSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { encoding: 'utf8' });
}

function cli(root: string, ...args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: join(root, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', SYNTRA_EXPERIMENTAL: '1' },
  });
}

function installed(): string {
  const root = sampleProject();
  expect(cli(root, 'init', '--yes').status).toBe(0);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'syntra');
  return root;
}

const edit = (root: string, path: string, from: string, to: string) => {
  const text = readFileSync(join(root, path), 'utf8');
  expect(text).toContain(from);
  writeFileSync(join(root, path), text.replace(from, to));
};

const PERCENT_BUG = "if (coupon.type === 'percent') return Math.max(0, amount - coupon.value);";
const PERCENT_FIX = "if (coupon.type === 'percent') return Math.max(0, amount - Math.round((amount * coupon.value) / 100));";
const JUNIT = { command: 'node --test --test-reporter=junit --test-reporter-destination=.syntra/reports/junit.xml', artifact: '.syntra/reports/junit.xml' };

function perTestReports(root: string): void {
  mkdirSync(join(root, '.syntra'), { recursive: true });
  writeFileSync(join(root, '.syntra', 'gates.json'), JSON.stringify({ gates: { 'gate.regression-proof': JUNIT, 'gate.no-regression': JUNIT } }, null, 2));
}

const sourceOf = (root: string) => Object.fromEntries(Object.entries(hashTree(root)).filter(([path]) => /^(src|test)\//.test(path) || path === 'package.json'));

describe('sample workflows (examples/orders-api)', () => {
  it('should run the sample as shipped: build and tests pass, lint and coverage are honestly NOT_VERIFIED', () => {
    const gates = cli(installed(), 'gates', 'run', '--json');
    const report = JSON.parse(gates.stdout) as { status: string; records: Array<{ gate: string; status: string }> };
    const status = Object.fromEntries(report.records.map((record) => [record.gate, record.status]));

    expect(status).toMatchObject({ 'gate.build': 'PASS', 'gate.unit-tests': 'PASS', 'gate.security-scan': 'PASS', 'gate.lint': 'NOT_VERIFIED', 'gate.coverage-80': 'NOT_VERIFIED' });
    expect(gates.status).toBe(2);
  });

  it('W2 existing codebase: maps structure and stack without touching the source', () => {
    const root = installed();
    const before = sourceOf(root);

    expect(cli(root, 'repo', 'index').status).toBe(0);
    const map = cli(root, 'repo', 'map');
    const facts = cli(root, 'foundation', 'facts');
    const impact = cli(root, 'impact', 'src/orders.js');

    expect(map.stdout).toContain('test [2 file(s), javascript]\n  uses: src (3)');
    expect(facts.stdout).toContain('Languages: javascript');
    expect(impact.stdout).toContain('related tests: test/orders.test.js');
    expect(sourceOf(root)).toEqual(before);
  });

  it('W3 requirement to evidence: spec, questions, plan, tasks, resume, verify', () => {
    const root = installed();
    expect(cli(root, 'spec', 'specify', 'Add GET /orders/:id/receipt with subtotal, discount and total', '--id', 'receipt').status).toBe(0);
    expect(cli(root, 'spec', 'check', 'receipt').status).toBe(1);
    expect(cli(root, 'spec', 'clarify', 'receipt', '--answer', 'Q-1=Any API client', '--answer', 'Q-2=404 for an unknown order', '--answer', 'Q-3=Persistence').status).toBe(0);
    edit(root, 'specs/receipt/spec.md', '<!-- - FR-001: <what the system does>\n       - SC-001: Given <state>, when <action>, then <result>. Test: `<test name>` -->',
      '- FR-001: GET /orders/:id/receipt returns subtotal, discount and total\n  - SC-001: Given a 10% coupon on 2000, when the receipt is read, then the total is 1800. Test: `receipt lists subtotal, discount and total`');
    edit(root, 'specs/receipt/spec.md', '<!-- - T-001: <one change>\n       - Covers: FR-001\n       - After: none\n       - Files: src/…\n       - Gates: gate.unit-tests -->',
      '- T-001: Add receipt(order) and its route\n  - Covers: FR-001\n  - After: none\n  - Files: src/orders.js, src/app.js\n  - Gates: gate.unit-tests');
    expect(cli(root, 'spec', 'check', 'receipt').stdout).toContain('Consistent');
    expect(cli(root, 'spec', 'plan', 'receipt').stdout).toContain('Locked specs/receipt/spec.lock.json (1 requirement(s), 1 task(s))');
    expect(cli(root, 'spec', 'checkpoint', 'receipt', 'T-001', 'in-progress').status).toBe(0);
    // An interrupted session picks up where it stopped.
    expect(cli(root, 'spec', 'resume', 'receipt').stdout).toContain('in progress: T-001');

    edit(root, 'src/orders.js', PERCENT_BUG, PERCENT_FIX);
    edit(root, 'src/orders.js', 'module.exports = { subtotal, applyCoupon, orderTotal };',
      'function receipt(order) {\n  const total = orderTotal(order);\n  const before = subtotal(order.items);\n  return { id: order.id, subtotal: before, discount: before - total, total };\n}\n\nmodule.exports = { subtotal, applyCoupon, orderTotal, receipt };');
    writeFileSync(join(root, 'test', 'receipt.test.js'), [
      "'use strict';",
      "const test = require('node:test');",
      "const assert = require('node:assert/strict');",
      "const { receipt } = require('../src/orders');",
      "test('receipt lists subtotal, discount and total', () => {",
      "  const order = { id: 'A-1', items: [{ sku: 'book', unitPrice: 2000, quantity: 1 }], coupon: { type: 'percent', value: 10 } };",
      '  assert.deepEqual(receipt(order), { id: \'A-1\', subtotal: 2000, discount: 200, total: 1800 });',
      '});',
      '',
    ].join('\n'));
    perTestReports(root);
    expect(cli(root, 'spec', 'checkpoint', 'receipt', 'T-001', 'done').status).toBe(0);

    const verify = cli(root, 'spec', 'verify', 'receipt');
    expect(verify.stdout).toContain('# Spec receipt: PASS');
    expect(verify.stdout).toContain('| FR-001 | SC-001 | receipt lists subtotal, discount and total | PASS |');
  });

  it('W4 bug fix: the regression test must fail without the fix and pass with it', () => {
    const root = installed();
    perTestReports(root);
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'per-test reports');
    git(root, 'switch', '-q', '-c', 'fix/percent-coupon');
    const regressionTest = "\ntest('a percent coupon takes that share off', () => {\n  assert.equal(applyCoupon(2000, { type: 'percent', value: 10 }), 1800);\n});\n";
    writeFileSync(join(root, 'test', 'orders.test.js'), readFileSync(join(root, 'test', 'orders.test.js'), 'utf8') + regressionTest);
    const gates = (...extra: string[]) => cli(root, 'gates', 'run', '--gate', 'gate.regression-proof,gate.no-regression', '--json', ...extra);
    const status = (run: ReturnType<typeof gates>) => Object.fromEntries((JSON.parse(run.stdout) as { records: Array<{ gate: string; status: string }> }).records.map((record) => [record.gate, record.status]));

    // A test alone does not prove a fix: it fails before and after.
    expect(status(gates())).toMatchObject({ 'gate.unit-tests': 'FAIL', 'gate.regression-proof': 'FAIL' });

    edit(root, 'src/orders.js', PERCENT_BUG, PERCENT_FIX);
    expect(status(gates())).toMatchObject({ 'gate.unit-tests': 'PASS', 'gate.regression-proof': 'PASS', 'gate.no-regression': 'PASS' });
  }, 120000);

  it.each([
    ['security review', 'Review the orders API for injection and authorization issues', /agent\.security-auditor/],
    ['frontend', 'Build a React page that shows the order receipt', /frontend\.component-engineering/],
    ['database', 'Add a PostgreSQL table and migration for orders with indexes', /backend\.database-design/],
    ['QA', 'Write end-to-end tests for the checkout flow', /quality\.e2e-testing/],
    ['mobile', 'Add an order history screen to the React Native app', /mobile\.cross-platform-development/],
  ])('W6 multi-domain: plans a %s task with the matching capability or agent', (_domain, task, expected) => {
    const plan = cli(installed(), 'plan', task, '--json');
    expect(plan.status, plan.stderr).toBe(0);
    expect(plan.stdout).toMatch(expected);
  });
});
