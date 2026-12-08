import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import { MAINTAINABILITY_RULES } from '../../src/core/maintainability';
import { analyzeProject, describeFindings, type MaintainabilityAnalysis } from '../../src/quality';
import { REPO_ROOT } from '../helpers/repo-root';

/**
 * Syntra applies its own engineering standards (docs/engineering/): it passes gate.maintainability against
 * its accepted list, keeps that list tight, and keeps the documents that describe it in step with the code.
 */
const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8');
const REGISTER = 'docs/engineering/tech-debt-register.md';
const DEPENDENCY_TEST = 'tests/architecture/dependency-rules.test.ts';

let analysis: MaintainabilityAnalysis;
const measured = () => {
  if (analysis.state !== 'measured') throw new Error(`not measured: ${analysis.reason}`);
  return analysis;
};

/** Text between a level-2 heading starting with `title` and the next level-2 heading. */
function section(markdown: string, title: string): string {
  const start = markdown.indexOf(`\n## ${title}`);
  if (start < 0) throw new Error(`no section "${title}"`);
  const end = markdown.indexOf('\n## ', start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

const registerIds = () => [...read(REGISTER).matchAll(/^## (TD-\d+) /gm)].map((match) => match[1]!);
const registerCounts = () => new Map([...read(REGISTER).matchAll(/^\| (TD-\d+) \|[^|]+\| (\d+) \|/gm)].map((match) => [match[1]!, Number(match[2])]));
const recordedViolations = (id: string) => [...read(DEPENDENCY_TEST).matchAll(new RegExp(`': '${id}:`, 'g'))].length;

describe('Syntra against its own maintainability gate', () => {
  beforeAll(() => {
    analysis = analyzeProject(REPO_ROOT, { typescript: ts });
  }, 120_000);

  it('should have no new or worsened finding', () => {
    const { ratchet } = measured();

    expect(describeFindings(ratchet, ['new', 'worsened'])).toEqual([]);
    expect(ratchet.passed).toBe(true);
  });

  it('should keep the accepted list tight: run foundation maintainability --tighten after an improvement', () => {
    const loose = measured().ratchet.improved.map(({ accepted, value }) => `${accepted.file} ${accepted.symbol} [${accepted.rule}] accepted ${accepted.value}, now ${value ?? 'gone'}`);

    expect(loose).toEqual([]);
  });

  it('should give every accepted debt a register id that has an entry, and leave no entry unused', () => {
    const { config } = measured();
    const debtRefs = new Set(config.accepted.filter((entry) => entry.kind === 'debt').map((entry) => entry.ref ?? '(no ref)'));
    const used = (id: string) => debtRefs.has(id) || recordedViolations(id) > 0;

    expect([...debtRefs].filter((ref) => !registerIds().includes(ref))).toEqual([]);
    expect(registerIds().filter((id) => !used(id))).toEqual([]);
  });

  it('should keep the counts in the register equal to the accepted list', () => {
    const { config } = measured();
    const actual = new Map(registerIds().map((id) => [id, config.accepted.filter((entry) => entry.ref === id).length + recordedViolations(id)]));

    expect(Object.fromEntries(registerCounts())).toEqual(Object.fromEntries(actual));
  });

  it('should class every register entry by impact: correctness, security, maintainability or workflow', () => {
    const rows = [...read(REGISTER).matchAll(/^\| (TD-\d+) \|[^|]+\| \d+ \| ([^|]+) \|/gm)].map((match) => [match[1]!, match[2]!.trim()]);
    const unclassed = rows.filter(([, impact]) => !['correctness', 'security', 'maintainability', 'workflow'].includes(impact!));

    expect(rows.map(([id]) => id)).toEqual(registerIds());
    expect(unclassed).toEqual([]);
  });

  it('should name every exemption in the register, so none is granted quietly', () => {
    const listed = section(read(REGISTER), 'Exemptions');
    const exempted = measured().config.accepted.filter((entry) => entry.kind === 'exemption').map((entry) => entry.file);

    expect(exempted.filter((file) => !listed.includes(`\`${file}\``))).toEqual([]);
  });
});

describe('engineering documents match the code', () => {
  it('should list exactly the rules the gate implements', () => {
    const documented = [...section(read('docs/engineering/quality-gates.md'), 'Rules').matchAll(/^\| `([a-z-]+)` \|/gm)].map((match) => match[1]);

    expect(documented).toEqual([...MAINTAINABILITY_RULES]);
  });

  it('should describe every src and src/core directory in docs/v2/06 §2', () => {
    const tree = section(read('docs/v2/06-repository-structure.md'), '2. Structure');
    const directories = (path: string) => readdirSync(join(REPO_ROOT, path), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    const missing = [...directories('src'), ...directories('src/core')].filter((name) => !tree.includes(`── ${name}/`));

    expect(missing).toEqual([]);
  });
});
