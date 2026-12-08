import { describe, expect, it } from 'vitest';
import { baselineEntries, compareFindings, findingsGrowth, fingerprintFindings, normalizeUri, parseFindingsBaseline, parseSarif, serializeFindingsBaseline, type SarifFinding } from '../../../src/core/findings';

const sarif = (results: unknown[], version = '2.1.0') => JSON.stringify({ version, runs: [{ tool: { driver: { name: 't' } }, results }] });
type At = { ruleId: string; uri: string; startLine: number; text?: string; level?: string };
const sarifResult = ({ ruleId, uri, startLine, text = 'problem', level }: At) => ({ ruleId, ...(level ? { level } : {}), message: { text }, locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine } } }] });
const finding = (rule: string, file: string, line: number, message = 'problem'): SarifFinding => ({ rule, level: 'warning', file, line, message });

describe('parseSarif', () => {
  it('should read rule, level (default warning), location and message of every result', () => {
    const parsed = parseSarif(sarif([sarifResult({ ruleId: 'R1', uri: 'src/A.java', startLine: 3, text: 'bad  call' }), sarifResult({ ruleId: 'R2', uri: 'file:///repo/src/B.java', startLine: 9, text: 'x', level: 'error' })]), '/repo');

    expect(parsed).toEqual({ ok: true, findings: [{ rule: 'R1', level: 'warning', file: 'src/A.java', line: 3, message: 'bad call' }, { rule: 'R2', level: 'error', file: 'src/B.java', line: 9, message: 'x' }] });
  });

  it('should skip results suppressed in source, but not rejected suppressions', () => {
    const quiet = { ...sarifResult({ ruleId: 'R1', uri: 'a.ts', startLine: 1 }), suppressions: [{ kind: 'inSource' }] };
    const rejected = { ...sarifResult({ ruleId: 'R2', uri: 'a.ts', startLine: 2 }), suppressions: [{ kind: 'external', status: 'rejected' }] };

    expect(parseSarif(sarif([quiet, rejected]))).toMatchObject({ ok: true, findings: [{ rule: 'R2' }] });
  });

  it('should refuse what is not SARIF 2.1.0 rather than read it as no findings', () => {
    expect(parseSarif('{')).toMatchObject({ ok: false, error: expect.stringContaining('not JSON') as unknown });
    expect(parseSarif(sarif([], '2.0.0'))).toMatchObject({ ok: false, error: expect.stringContaining('2.1.0') as unknown });
    expect(parseSarif('{"version":"2.1.0"}')).toMatchObject({ ok: false, error: expect.stringContaining('runs') as unknown });
    expect(parseSarif(sarif([{ message: { text: 'x' } }]))).toMatchObject({ ok: false, error: 'runs[0].results[0] has no ruleId' });
    expect(parseSarif(sarif([sarifResult({ ruleId: 'R', uri: 'a', startLine: 1, text: 'x', level: 'fatal' })]))).toMatchObject({ ok: false, error: expect.stringContaining('level "fatal"') as unknown });
  });

  it('should normalise URIs to repository-relative paths with forward slashes', () => {
    expect(normalizeUri('./src\\main\\A.java')).toBe('src/main/A.java');
    expect(normalizeUri('file:///C:/work/repo/src/A.java', 'C:\\work\\repo')).toBe('src/A.java');
    expect(normalizeUri('src/My%20File.ts')).toBe('src/My File.ts');
  });
});

describe('fingerprints and comparison', () => {
  const lines: Record<string, string[]> = { 'A.java': ['class A {', '  run();', '  run();', '}'] };
  const read = (file: string, line: number) => lines[file]?.[line - 1] ?? null;

  it('should keep a fingerprint when the line moves or its whitespace changes', () => {
    const [before] = fingerprintFindings([finding('R', 'A.java', 2)], read);
    const moved = fingerprintFindings([finding('R', 'A.java', 12)], () => '\trun();');
    const respaced = fingerprintFindings([finding('R', 'A.java', 5)], () => '      run();   ');

    expect(moved[0]!.fingerprint).toBe(before!.fingerprint);
    expect(respaced[0]!.fingerprint).toBe(before!.fingerprint);
  });

  it('should tell identical findings in one file apart, and fall back to the message when the line is unreadable', () => {
    const both = fingerprintFindings([finding('R', 'A.java', 3), finding('R', 'A.java', 2)], read);
    const gone = fingerprintFindings([finding('R', 'Gone.java', 1, 'm1'), finding('R', 'Gone.java', 1, 'm2')], read);

    expect(new Set(both.map((item) => item.fingerprint)).size).toBe(2);
    expect(new Set(gone.map((item) => item.fingerprint)).size).toBe(2);
  });

  it('should report new, more severe and fixed findings', () => {
    const accepted = baselineEntries(fingerprintFindings([finding('R', 'A.java', 2), finding('S', 'A.java', 1)], read));
    const now = fingerprintFindings([{ ...finding('R', 'A.java', 2), level: 'error' }, finding('T', 'A.java', 4)], read);
    const comparison = compareFindings(now, accepted);

    expect(comparison.added.map((item) => item.rule)).toEqual(['T']);
    expect(comparison.worsened.map((item) => `${item.accepted.level}->${item.finding.level}`)).toEqual(['warning->error']);
    expect(comparison.fixed.map((item) => item.rule)).toEqual(['S']);
  });

  it('should list baseline growth: added entries and raised levels, never removals', () => {
    const before = baselineEntries(fingerprintFindings([finding('R', 'A.java', 2), finding('S', 'A.java', 1)], read));
    const after = baselineEntries(fingerprintFindings([{ ...finding('R', 'A.java', 2), level: 'error' }, finding('T', 'A.java', 4)], read));
    const growth = findingsGrowth(before, after);

    expect(growth).toHaveLength(2);
    expect(growth.some((line) => /^finding added sha256:[0-9a-f]{64} T A\.java$/.test(line))).toBe(true);
    expect(growth.some((line) => line.startsWith('finding level raised') && line.endsWith('warning -> error'))).toBe(true);
    expect(findingsGrowth(after, [])).toEqual([]);
  });
});

describe('findings baseline file', () => {
  it('should round-trip, treat a missing file as empty and refuse a malformed one', () => {
    const entries = baselineEntries(fingerprintFindings([finding('R', 'a.ts', 1)], () => 'x'));

    expect(parseFindingsBaseline(serializeFindingsBaseline(entries))).toEqual({ ok: true, entries, found: true });
    expect(parseFindingsBaseline(null)).toEqual({ ok: true, entries: [], found: false });
    expect(parseFindingsBaseline('{"version":1,"findings":[{"rule":"R"}]}')).toMatchObject({ ok: false, error: expect.stringContaining('findings[0]') as unknown });
    expect(parseFindingsBaseline('[]')).toMatchObject({ ok: false });
  });
});
