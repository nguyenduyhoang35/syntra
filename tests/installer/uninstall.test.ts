import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSetup } from '../../src/app/setup';
import { doctor, uninstall } from '../../src/installer';
import { hashTree, writeTree } from '../helpers/fs-tree';
import { REPO_ROOT } from '../helpers/repo-root';

const DIST = join(REPO_ROOT, 'dist');
const withoutState = (tree: Record<string, string>) => Object.fromEntries(Object.entries(tree).filter(([path]) => !path.startsWith('.syntra/')));

describe('uninstall', () => {
  it('should undo every install and update, back to the project before the first setup', () => {
    const root = writeTree({ 'package.json': '{"name":"x"}\n', 'AGENTS.md': '# Team rules\n', '.claude/settings.json': '{"model":"opus"}\n' });
    const before = hashTree(root);
    runSetup({ root, adapters: ['claude-code'], distDir: DIST });
    runSetup({ root, adapters: ['claude-code', 'codex'], distDir: DIST });

    const result = uninstall(root);

    expect(result.rolledBack).toHaveLength(2);
    expect(withoutState(hashTree(root))).toEqual(before);
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('# Team rules\n');
    expect(doctor(root).issues.map((issue) => issue.code)).toEqual(['NOT_INSTALLED']);
  });

  it('should keep the project data in the state directory and say so', () => {
    const root = writeTree({});
    runSetup({ root, distDir: DIST });
    mkdirSync(join(root, '.syntra', 'runs'), { recursive: true });
    writeFileSync(join(root, '.syntra', 'runs', 'r1.json'), '{}');

    const { kept } = uninstall(root);

    expect(kept).toEqual(expect.arrayContaining(['.syntra/runs (project data)', '.syntra/transactions']));
    expect(readFileSync(join(root, '.syntra', 'runs', 'r1.json'), 'utf8')).toBe('{}');
  });

  it('should not discard an edit made after install unless forced', () => {
    const root = writeTree({});
    runSetup({ root, distDir: DIST });
    const edited = join(root, '.claude', 'rules', 'security.md');
    writeFileSync(edited, 'my own rule\n');

    expect(() => uninstall(root)).toThrow(/security\.md modified after the transaction/);
    expect(readFileSync(edited, 'utf8')).toBe('my own rule\n');

    uninstall(root, { force: true });
    expect(doctor(root).manifest).toBeNull();
  });

  it('should say when there is nothing to uninstall', () => {
    expect(() => uninstall(writeTree({}))).toThrow('Nothing to uninstall');
  });
});
