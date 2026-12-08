import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { acceptBaseline, tightenBaseline } from '../../../src/app/maintainability';
import { runQualityGates } from '../../../src/app/gates';
import { MAINTAINABILITY_CONFIG_PATH } from '../../../src/core/maintainability';
import { gateById, MaintainabilityGate } from '../../../src/quality';
import { runCli } from '../../helpers/cli-runner';
import { writeTree } from '../../helpers/fs-tree';

const sink = () => ({ write: (gate: string, name: string) => ({ path: `evidence/${gate}.${name}`, checksum: 'sha256:x' }) });
const gate = gateById('gate.maintainability')!;
const run = (root: string, typescript: typeof ts | null = ts) => new MaintainabilityGate({ root, evidence: sink(), typescript }).run(gate);
const longFunction = (name: string, count: number) => `function ${name}() {\n${Array.from({ length: count }, (_, index) => `  const v${index} = ${index};`).join('\n')}\n  return 0;\n}\n`;
/** Status and a fragment of the reason, checked one by one so a failure names which part differs. */
function expectOutcome(outcome: { status: string; reason?: string | null } | undefined, status: string, fragment: string): void {
  expect(outcome?.status).toBe(status);
  expect(outcome?.reason).toContain(fragment);
}
const accepted = (root: string) => (JSON.parse(readFileSync(join(root, MAINTAINABILITY_CONFIG_PATH), 'utf8')) as { accepted: Array<{ symbol: string; value: number; kind: string; reason?: string }> }).accepted;

describe('gate.maintainability', () => {
  it('should be an opt-in, built-in static-analysis gate', () => {
    expect(gate).toMatchObject({ category: 'static-analysis', support: 'built-in' });
  });

  it('should be NOT_VERIFIED without TypeScript or JavaScript sources, and without the typescript package', () => {
    expectOutcome(run(writeTree({ 'main.py': 'print(1)\n' })), 'NOT_VERIFIED', 'no TypeScript or JavaScript source');
    expectOutcome(run(writeTree({ 'src/a.ts': 'export const a = 1;\n' }), null), 'NOT_VERIFIED', 'no typescript package is installed');
  });

  it('should be NOT_VERIFIED, not PASS, when the settings file is invalid', () => {
    const root = writeTree({ 'src/a.ts': 'export const a = 1;\n', [MAINTAINABILITY_CONFIG_PATH]: '{"accepted":[{"rule":"function-length","file":"a","symbol":"f","value":1,"kind":"false-positive"}]}' });

    expectOutcome(run(root), 'NOT_VERIFIED', 'accepted[0]: a reason is required');
  });

  it('should fail on a new finding and pass once it is accepted as debt with a reason', () => {
    const root = writeTree({ 'src/a.ts': longFunction('build', 70) });

    expectOutcome(run(root), 'FAIL', 'new: src/a.ts:1 build [function-length]');
    expect(acceptBaseline(root, { reason: '' })).toEqual({ state: 'refused', reason: 'accepting debt needs --reason: why it is accepted and when it will be paid (a reason is required)' });
    expect(acceptBaseline(root, { reason: 'adopting the gate', ref: 'TD-01' })).toMatchObject({ state: 'written', before: 0, after: 1 });
    expectOutcome(run(root), 'PASS', '1 accepted debt');
  });

  it('should fail when accepted debt gets worse, and tighten the baseline when it gets better', () => {
    const root = writeTree({ 'src/a.ts': longFunction('build', 70) });
    acceptBaseline(root, { reason: 'adopting the gate' });

    const worse = writeTree({ 'src/a.ts': longFunction('build', 80), [MAINTAINABILITY_CONFIG_PATH]: readFileSync(join(root, MAINTAINABILITY_CONFIG_PATH), 'utf8') });
    expectOutcome(run(worse), 'FAIL', 'worsened: src/a.ts:1 build [function-length] 83 lines (limit 60) (accepted 73)');

    const better = writeTree({ 'src/a.ts': longFunction('build', 65), [MAINTAINABILITY_CONFIG_PATH]: readFileSync(join(root, MAINTAINABILITY_CONFIG_PATH), 'utf8') });
    expectOutcome(run(better), 'PASS', '1 accepted finding(s) improved or resolved');
    expect(tightenBaseline(better)).toMatchObject({ state: 'written', before: 1, after: 1 });
    expect(accepted(better)).toEqual([expect.objectContaining({ symbol: 'build', value: 68, kind: 'debt', reason: 'adopting the gate' })]);
  });

  it('should run from gates run when the project names it', async () => {
    const root = writeTree({ 'package.json': '{"name":"p"}\n', 'src/a.ts': 'export const a = (x: any) => x;\n' });

    const { report } = await runQualityGates({ root, gates: ['gate.maintainability'] });

    expectOutcome(report.records.find((record) => record.gate === 'gate.maintainability'), 'FAIL', '[explicit-any]');
  });
});

describe('foundation maintainability (CLI)', () => {
  it('should report, refuse to accept debt without a reason, and accept it with one', async () => {
    const root = writeTree({ 'src/a.ts': longFunction('build', 70) });

    const refused = await runCli(root, ['foundation', 'maintainability', '--accept', '--experimental']);
    const acceptedRun = await runCli(root, ['foundation', 'maintainability', '--accept', '--reason', 'adopting the gate, paid in TD-01', '--ref', 'TD-01', '--experimental']);

    expect([refused.code, acceptedRun.code]).toEqual([1, 0]);
    expect(refused.out).toContain('Refused: accepting debt needs --reason');
    expect(acceptedRun.out).toContain('0 → 1 entries');
    expect(accepted(root)).toEqual([expect.objectContaining({ reason: 'adopting the gate, paid in TD-01', kind: 'debt' })]);
  });

  it('should exit 1 and list new findings without a settings file, then 0 once they are accepted', async () => {
    const root = writeTree({ 'src/a.ts': longFunction('build', 70) });

    const failing = await runCli(root, ['foundation', 'maintainability', '--experimental']);
    await runCli(root, ['foundation', 'maintainability', '--accept', '--reason', 'adopting the gate', '--experimental']);
    const passing = await runCli(root, ['foundation', 'maintainability', '--experimental']);

    expect([failing.code, passing.code]).toEqual([1, 0]);
    expect(failing.out).toContain('new: src/a.ts:1 build [function-length]');
    expect(failing.out).toContain('No .syntra/maintainability.json');
    expect(passing.out).toContain('PASS: 1 file(s), 0 excluded: 0 new, 0 worsened, 1 accepted debt');
  });

  it('should suggest --tighten after an improvement, and tighten the accepted value', async () => {
    const root = writeTree({ 'src/a.ts': longFunction('build', 70) });
    await runCli(root, ['foundation', 'maintainability', '--accept', '--reason', 'adopting the gate', '--experimental']);
    writeFileSync(join(root, 'src/a.ts'), longFunction('build', 65));

    const report = await runCli(root, ['foundation', 'maintainability', '--experimental']);
    const tightened = await runCli(root, ['foundation', 'maintainability', '--tighten', '--json', '--experimental']);

    expect(report.out).toContain('improved: src/a.ts build [function-length] 73 → 68');
    expect(report.out).toContain('run with --tighten');
    expect([report.code, tightened.code]).toEqual([0, 0]);
    expect(JSON.parse(tightened.out)).toMatchObject({ state: 'written', before: 1, after: 1 });
    expect(accepted(root)[0]?.value).toBe(68);
  });

  it('should exit 2 with NOT_VERIFIED when nothing can be measured, in text and in JSON', async () => {
    const root = writeTree({ 'main.py': 'print(1)\n' });

    const text = await runCli(root, ['foundation', 'maintainability', '--experimental']);
    const json = await runCli(root, ['foundation', 'maintainability', '--json', '--experimental']);

    expect([text.code, json.code]).toEqual([2, 2]);
    expect(text.out).toContain('NOT_VERIFIED: no TypeScript or JavaScript source');
    expect(JSON.parse(json.out)).toMatchObject({ state: 'not-measured' });
  });

  it('should refuse --tighten together with --accept', async () => {
    const result = await runCli(writeTree({ 'src/a.ts': 'export const a = 1;\n' }), ['foundation', 'maintainability', '--tighten', '--accept', '--experimental']);

    expect(result.code).toBe(1);
    expect(result.err).toContain('do not go together');
  });
});
