import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claudeCodeAdapter } from '../../src/adapters/claude-code';
import { loadPolicyHookAssets } from '../../src/app/policy-hook-assets';
import { applyInMemory } from '../../src/installer/apply-in-memory';
import { KnowledgeIndex, Registry, validateCatalog, type ProfileEntry } from '../../src/registry';
import { REPO_ROOT } from '../helpers/repo-root';

/** Agents and rules written for one kind of project are installed only where they apply (docs/v2/16). */
const report = validateCatalog(join(REPO_ROOT, 'catalog'));
const registry = new Registry(report.entries);
const ORM_SPECIFIC = /prisma|postgres|\$transaction|findMany|findUnique|```(js|javascript|ts|typescript)\b/i;
const NODE_SPECIFIC = /\bexpress\b|express-rate-limit|\bpino\b|helmet|```(js|javascript|ts|typescript)\b/i;

function generate(projectStacks: string[]): Map<string, string> {
  const result = claudeCodeAdapter.generate({
    registry,
    knowledge: new KnowledgeIndex(report.loaded),
    profile: registry.get('profile.standard') as ProfileEntry,
    policies: report.policies,
    hookFiles: loadPolicyHookAssets(join(REPO_ROOT, 'dist')).files,
    toolkitVersion: '2.0.0-dev',
    enabledTools: [],
    projectStacks,
  });
  return applyInMemory(result.operations);
}

const agentsOf = (stacks: string[]) =>
  [...generate(stacks).keys()].filter((path) => path.startsWith('.claude/agents/')).map((path) => basename(path, '.md'));

describe('stack-aware selection', () => {
  it('should not give a Java service the mobile, web, design or SEO agents', () => {
    const agents = agentsOf(['java']);
    expect(agents).toContain('backend');
    for (const name of ['mobile', 'frontend', 'ui-ux-designer', 'copywriter-seo']) expect(agents, name).not.toContain(name);
  });

  it('should give the mobile agent only to mobile projects', () => {
    expect(agentsOf(['typescript'])).not.toContain('mobile');
    expect(agentsOf(['typescript', 'react-native'])).toContain('mobile');
    expect(agentsOf(['kotlin', 'android'])).toEqual(expect.arrayContaining(['mobile', 'ui-ux-designer']));
    expect(agentsOf(['dart', 'flutter'])).toContain('mobile');
  });

  it('should keep the web agents for JavaScript and TypeScript projects, alone or mixed', () => {
    for (const stacks of [['typescript'], ['javascript'], ['java', 'typescript']]) {
      expect(agentsOf(stacks), stacks.join()).toEqual(expect.arrayContaining(['frontend', 'ui-ux-designer', 'copywriter-seo']));
    }
  });

  it('should give other stacks database rules that name no ORM or database product', () => {
    for (const stacks of [['java'], ['python'], ['go']]) {
      const files = generate(stacks);
      for (const rule of ['sql-patterns', 'database']) {
        // The frontmatter's path globs may name ORM folders; only the guidance itself must be neutral.
        const text = files.get(`.claude/rules/${rule}.md`)?.replace(/^---\n[\s\S]*?\n---\n/, '');
        expect(text, `${rule} (${stacks.join()})`).toBeDefined();
        expect(text!.split('\n').find((line) => ORM_SPECIFIC.test(line)), `${rule} (${stacks.join()})`).toBeUndefined();
      }
    }
    expect(generate(['typescript']).get('.claude/rules/sql-patterns.md')).toContain('Prisma');
  });

  it('should give other stacks error, monitoring, security and Git rules without Node examples', () => {
    for (const stacks of [['java'], ['python'], ['go']]) {
      const files = generate(stacks);
      for (const rule of ['error-handling', 'monitoring', 'security', 'git-workflow']) {
        const text = files.get(`.claude/rules/${rule}.md`);
        expect(text, `${rule} (${stacks.join()})`).toBeDefined();
        expect(text!.split('\n').find((line) => NODE_SPECIFIC.test(line)), `${rule} (${stacks.join()})`).toBeUndefined();
      }
    }
    expect(generate(['typescript']).get('.claude/rules/error-handling.md')).toContain('Express');
  });
});
