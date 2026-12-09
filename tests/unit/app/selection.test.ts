import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSetup } from '../../../src/app/setup';
import { writeTree } from '../../helpers/fs-tree';
import { REPO_ROOT } from '../../helpers/repo-root';

/** A project can leave out toolkit entries that do not fit it, each with a reason (.syntra/selection.json). */
const DIST = join(REPO_ROOT, 'dist');
const POM = '<project><artifactId>service</artifactId><dependencies><dependency><artifactId>spring-boot-starter</artifactId></dependency></dependencies></project>';

function project(selection?: unknown): string {
  const root = writeTree({ 'pom.xml': POM });
  if (selection !== undefined) {
    mkdirSync(join(root, '.syntra'), { recursive: true });
    writeFileSync(join(root, '.syntra', 'selection.json'), typeof selection === 'string' ? selection : JSON.stringify(selection));
  }
  return root;
}

const planned = (root: string) => runSetup({ root, dryRun: true, distDir: DIST }).plan.changes.map((change) => change.path);

describe('project selection', () => {
  it('should install every entry the profile selects when the project has no selection file', () => {
    expect(planned(project())).toContain('.claude/rules/git-workflow.md');
  });

  it('should leave out the excluded entries and say so', () => {
    const root = project({ exclude: { 'rule.git-workflow': 'The team follows its own branching model', 'agent.qa': 'QA works outside the repository' } });

    const outcome = runSetup({ root, dryRun: true, distDir: DIST });
    const paths = outcome.plan.changes.map((change) => change.path);

    expect(paths).not.toContain('.claude/rules/git-workflow.md');
    expect(paths).not.toContain('.claude/agents/qa.md');
    expect(paths).toContain('.claude/rules/security.md');
    const notice = outcome.diagnostics.find((diagnostic) => diagnostic.code === 'W_PROJECT_EXCLUDES');
    expect(notice?.message).toContain('agent.qa, rule.git-workflow');
  });

  it('should remove the files of an entry excluded after setup', () => {
    const root = project();
    runSetup({ root, distDir: DIST });
    writeFileSync(join(root, '.syntra', 'selection.json'), JSON.stringify({ exclude: { 'rule.git-workflow': 'The team follows its own branching model' } }));

    const change = runSetup({ root, dryRun: true, distDir: DIST }).plan.changes.find((item) => item.path === '.claude/rules/git-workflow.md');

    expect(change?.action).toBe('delete');
    expect(change?.reason).toContain('.syntra/selection.json');
  });

  it('should keep an edited file of an entry excluded after setup', () => {
    const root = project();
    runSetup({ root, distDir: DIST });
    writeFileSync(join(root, '.claude', 'rules', 'git-workflow.md'), '# Our own branching notes\n');
    writeFileSync(join(root, '.syntra', 'selection.json'), JSON.stringify({ exclude: { 'rule.git-workflow': 'The team follows its own branching model' } }));

    const change = runSetup({ root, dryRun: true, distDir: DIST }).plan.changes.find((item) => item.path === '.claude/rules/git-workflow.md');

    expect(change?.action).toBe('skip');
  });

  it.each([
    ['an unknown id', { exclude: { 'rule.no-such-rule': 'typo' } }, /rule\.no-such-rule/],
    ['an entry kind that cannot be excluded', { exclude: { 'profile.standard': 'not an entry to leave out' } }, /profile\.standard/],
    ['an exclusion without a reason', { exclude: { 'rule.git-workflow': ' ' } }, /reason/],
    ['an unexpected field', { exclude: {}, include: ['rule.honesty'] }, /include/],
    ['malformed JSON', '{ "exclude": ', /selection\.json/],
  ])('should refuse %s', (_name, selection, message) => {
    expect(() => planned(project(selection))).toThrow(message);
  });
});
