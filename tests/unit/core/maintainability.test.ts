import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  acceptAsDebt,
  analyzeSources,
  applyRatchet,
  defaultMaintainabilityConfig,
  parseMaintainabilityConfig,
  thresholdsFor,
  tighten,
  type AcceptedFinding,
  type Finding,
  type MaintainabilityConfig,
  type MaintainabilityRule,
} from '../../../src/core/maintainability';

const config = (changes: Partial<MaintainabilityConfig> = {}): MaintainabilityConfig => ({ ...defaultMaintainabilityConfig(), ...changes });
const analyze = (files: Record<string, string>, settings = config()) => analyzeSources(ts, Object.entries(files).map(([path, text]) => ({ path, text })), settings);
const ofRule = (findings: Finding[], rule: MaintainabilityRule) => findings.filter((finding) => finding.rule === rule);
const lines = (count: number) => Array.from({ length: count }, (_, index) => `  const v${index} = ${index};`).join('\n');
const branches = (count: number) => Array.from({ length: count }, (_, index) => `  if (x === ${index}) return ${index};`).join('\n');

describe('maintainability: function metrics', () => {
  it('should report a function longer than the limit, and not one at the limit', () => {
    const findings = analyze({ 'src/long.ts': `export function long() {\n${lines(60)}\n}\nexport function fits() {\n${lines(58)}\n}\n` });

    expect(ofRule(findings, 'function-length')).toEqual([expect.objectContaining({ file: 'src/long.ts', symbol: 'long', value: 62, limit: 60 })]);
  });

  it('should count branches and boolean operators, but not those of a nested function', () => {
    const findings = analyze({
      'src/branchy.ts': `export function branchy(x: number) {\n${branches(14)}\n  return x > 0 && x < 9 ? 1 : 2;\n}\nexport function outer(x: number) {\n  const inner = () => {\n${branches(16)}\n    return 0;\n  };\n  return inner() + x;\n}\n`,
    });

    expect(ofRule(findings, 'cyclomatic-complexity').map((finding) => [finding.symbol, finding.value])).toEqual([
      ['branchy', 17],
      ['outer.inner', 17],
    ]);
  });

  it('should not count an else-if as deeper nesting', () => {
    const elseIfChain = `export function chain(x: number) {\n  if (x === 1) return 1;\n  else if (x === 2) return 2;\n  else if (x === 3) return 3;\n  else if (x === 4) return 4;\n  else if (x === 5) { for (const y of [1]) { while (y) { if (y) { switch (y) { default: return y; } } } } }\n  return 0;\n}\n`;

    const findings = ofRule(analyze({ 'src/chain.ts': elseIfChain }), 'nesting-depth');

    expect(findings).toEqual([expect.objectContaining({ symbol: 'chain', value: 5 })]);
  });

  it('should report more than four parameters, ignoring a this parameter', () => {
    const findings = analyze({ 'src/params.ts': 'export function five(a: number, b: number, c: number, d: number, e: number) { return a + b + c + d + e; }\nexport function four(this: void, a: number, b: number, c: number, d: number) { return a + b + c + d; }\n' });

    expect(ofRule(findings, 'parameter-count').map((finding) => finding.symbol)).toEqual(['five']);
  });

  it('should name methods by class and anonymous functions by position', () => {
    const findings = analyze({ 'src/names.ts': `export class Store {\n  save(a: 1, b: 2, c: 3, d: 4, e: 5) { return [a, b, c, d, e]; }\n}\nexport const run = () => [1].map((a, b, c, d, e) => [a, b, c, d, e]);\n` });

    expect(ofRule(findings, 'parameter-count').map((finding) => finding.symbol)).toEqual(['run.(anonymous 1)', 'Store.save']);
  });

  it('should apply per-path overrides after the defaults', () => {
    const settings = config({ overrides: [{ files: ['tests/**'], thresholds: { functionLines: 400 } }] });

    expect(thresholdsFor('tests/a.test.ts', settings).functionLines).toBe(400);
    expect(thresholdsFor('src/a.ts', settings).functionLines).toBe(60);
  });
});

describe('maintainability: shortcuts that hide problems', () => {
  it('should count explicit any per function', () => {
    const findings = analyze({ 'src/any.ts': 'export function load(input: any): any { return input as any; }\nexport const ok = (input: unknown) => input;\n' });

    expect(ofRule(findings, 'explicit-any')).toEqual([expect.objectContaining({ symbol: 'load', value: 3 })]);
  });

  it('should report an empty catch, but not one that says why or does something', () => {
    const findings = analyze({
      'src/catch.ts': `export function a() { try { JSON.parse(''); } catch {} }\nexport function b() { try { JSON.parse(''); } catch { /* absent file means no settings */ } }\nexport function c() { try { JSON.parse(''); } catch (error) { throw error; } }\n`,
    });

    expect(ofRule(findings, 'swallowed-error').map((finding) => finding.symbol)).toEqual(['a']);
  });

  it('should report lint and type suppressions that give no reason', () => {
    const source = [
      '// eslint-disable-next-line no-console',
      'console.log(1);',
      '// eslint-disable-next-line no-console -- the CLI prints to stdout',
      'console.log(2);',
      '// @ts-ignore',
      'const a: number = "x";',
      '// @ts-expect-error: the library types the callback wrongly',
      'const b: number = "y";',
      '// @ts-expect-error',
      'const c: number = "z";',
      'export { a, b, c };',
    ].join('\n');

    const [finding] = ofRule(analyze({ 'src/suppress.ts': source }), 'unexplained-suppression');

    expect(finding).toMatchObject({ value: 3, symbol: '(file)' });
    expect(finding?.message).toContain('lines 1, 5, 9');
  });

  it('should report work markers without a reference, and ignore marker words inside strings', () => {
    const source = ['// TODO handle retries', '// TODO(#12) handle retries', '// FIXME TD-03 remove after the migration', '// HACK see https://example.com/issue', "export const text = '// TODO not a comment';", '/* XXX */'].join('\n');

    const [finding] = ofRule(analyze({ 'src/todo.ts': source }), 'untracked-todo');

    expect(finding).toMatchObject({ value: 2 });
    expect(finding?.message).toContain('lines 1, 6');
  });
});

describe('maintainability: structure', () => {
  it('should report generic file, directory and function names once per path', () => {
    const findings = analyze({ 'src/utils/format.ts': 'export const process = () => 1;\n', 'src/utils/parse.ts': 'export const parse = () => 1;\n', 'src/helpers.ts': 'export const a = 1;\n', 'src/orders/pricing.ts': 'export const total = 1;\n' });

    expect(ofRule(findings, 'generic-name').map((finding) => `${finding.file} ${finding.symbol}`)).toEqual(['src/helpers.ts (file)', 'src/utils (file)', 'src/utils/format.ts process']);
  });

  it('should report a runtime import cycle once, and not a cycle made only of type imports', () => {
    const findings = analyze({
      'src/a.ts': "import { b } from './b';\nexport const a = () => b;\n",
      'src/b.ts': "import { a } from './a.js';\nexport const b = () => a;\n",
      'src/c.ts': "import type { D } from './d';\nexport type C = D;\n",
      'src/d.ts': "import { type C } from './c';\nexport type D = C | 1;\n",
      'src/index.ts': "export { a } from './a';\n",
    });

    expect(ofRule(findings, 'import-cycle')).toEqual([expect.objectContaining({ file: 'src/a.ts', symbol: 'src/a.ts <-> src/b.ts', value: 2 })]);
  });

  it('should report functions with the same body in different files', () => {
    const body = `{\n${lines(8)}\n  return v0;\n}`;
    const findings = analyze({ 'src/a.ts': `export function first() ${body}\n`, 'src/b.ts': `// copied\nexport function second()   ${body.replace(/\n/g, '\n  ')}\n`, 'src/c.ts': 'export function short() { return 1; }\nexport function other() { return 1; }\n' });

    expect(ofRule(findings, 'duplicate-function').map((finding) => `${finding.file} ${finding.symbol}`)).toEqual(['src/a.ts first', 'src/b.ts second']);
  });
});

describe('maintainability: unused exports', () => {
  const unused = (files: Record<string, string>, settings = config()) => ofRule(analyze(files, settings), 'unused-export').map((finding) => `${finding.file} ${finding.symbol}`);

  it('should report an export that no measured file uses, and not one that another file imports', () => {
    expect(unused({ 'src/a.ts': 'export const used = 1;\nexport function dead() {}\nexport interface Gone {}\n', 'src/b.ts': "import { used } from './a';\nexport const shown = used;\n" })).toEqual(['src/a.ts dead', 'src/a.ts Gone', 'src/b.ts shown']);
  });

  it('should count a use inside the file, a re-export from an index file and a use from a test', () => {
    const files = {
      'src/local.ts': 'export const LIMIT = 3;\nexport const twice = () => LIMIT * 2;\n',
      'src/index.ts': "export { twice } from './local';\n",
      'src/only-tested.ts': 'export const parse = (text: string) => text.trim();\n',
      'tests/only-tested.test.ts': "import { parse } from '../src/only-tested';\nparse(' a ');\n",
    };

    expect(unused(files)).toEqual([]);
  });

  it('should skip default exports, ambient declarations and files listed as entry points', () => {
    const files = { 'src/page.tsx': 'export const metadata = {};\nexport default function Page() { return null; }\n', 'src/api.ts': 'export function publicApi() {}\nexport declare const injected: number;\n' };

    expect(unused(files)).toEqual(['src/api.ts publicApi']);
    expect(unused(files, config({ entryPoints: [...config().entryPoints, 'src/api.ts'] }))).toEqual([]);
  });

  it('should not count a name that occurs only in a comment or a string', () => {
    expect(unused({ 'src/a.ts': 'export const hidden = 1;\n', 'src/b.ts': "// hidden\nexport default 'hidden';\n" })).toEqual(['src/a.ts hidden']);
  });
});

describe('maintainability: the accepted-findings ratchet', () => {
  const finding = (symbol: string, value: number): Finding => ({ rule: 'function-length', file: 'src/a.ts', symbol, value, limit: 60, line: 1, message: '' });
  const accepted = (symbol: string, value: number, kind: AcceptedFinding['kind'] = 'debt', reason?: string): AcceptedFinding => ({ rule: 'function-length', file: 'src/a.ts', symbol, value, kind, ...(reason ? { reason } : {}) });

  it('should fail on new and worsened findings, and pass accepted ones at or below their value', () => {
    const result = applyRatchet([finding('fresh', 70), finding('grew', 90), finding('same', 80), finding('designed', 75)], [accepted('grew', 85), accepted('same', 80), accepted('designed', 75, 'exemption', 'generated parser table')]);

    expect(result.findings.map((item) => [item.symbol, item.status])).toEqual([
      ['fresh', 'new'],
      ['grew', 'worsened'],
      ['same', 'debt'],
      ['designed', 'exemption'],
    ]);
    expect(result.passed).toBe(false);
  });

  it('should list accepted findings that improved or disappeared, and tighten them without raising any', () => {
    const findings = [finding('shrank', 65), finding('grew', 90)];
    const list = [accepted('shrank', 80), accepted('gone', 70), accepted('grew', 85)];

    expect(applyRatchet(findings, list).improved).toEqual([
      { accepted: accepted('shrank', 80), value: 65 },
      { accepted: accepted('gone', 70), value: null },
    ]);
    expect(tighten(findings, list)).toEqual([accepted('shrank', 65), accepted('grew', 85)]);
  });

  it('should record new and worsened findings as debt only with the given reason', () => {
    const result = acceptAsDebt([finding('fresh', 70), finding('grew', 90)], [accepted('grew', 85)], { reason: 'adopting the gate', ref: 'TD-01' });

    expect(result).toEqual([
      { ...accepted('fresh', 70), reason: 'adopting the gate', ref: 'TD-01' },
      { ...accepted('grew', 90), reason: 'adopting the gate', ref: 'TD-01' },
    ]);
  });
});

describe('maintainability: settings file', () => {
  it('should take defaults for a missing file', () => {
    const parsed = parseMaintainabilityConfig(null);

    expect(parsed).toEqual({ ok: true, config: defaultMaintainabilityConfig() });
  });

  it('should refuse an exemption without a reason, an unknown rule and a bad threshold, naming each', () => {
    const parsed = parseMaintainabilityConfig(JSON.stringify({ thresholds: { functionLines: 0, speed: 3 }, accepted: [{ rule: 'function-length', file: 'a.ts', symbol: 'f', value: 70, kind: 'exemption' }, { rule: 'style', file: 'a.ts', symbol: 'f', value: 1, kind: 'debt' }] }));

    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? [] : parsed.errors).toEqual([
      'thresholds.functionLines must be a positive integer',
      'thresholds.speed is not a threshold (functionLines, cyclomaticComplexity, nestingDepth, parameters, fileLines, duplicateMinLines)',
      'accepted[0]: a reason is required',
      expect.stringMatching(/^accepted\[1\]: rule must be one of/),
    ]);
  });

  it('should refuse a file that is not JSON instead of ignoring it', () => {
    const parsed = parseMaintainabilityConfig('{ not json');

    expect(parsed.ok).toBe(false);
  });
});
