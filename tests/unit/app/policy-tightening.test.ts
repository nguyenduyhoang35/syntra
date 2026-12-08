import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installPack, previewPack } from '../../../src/app/packs';
import { digestWithProjectPolicy, effectivePolicies, PROJECT_POLICY, withPackPolicy } from '../../../src/app/policy-tightening';
import { runSetup } from '../../../src/app/setup';
import { PolicyEngine } from '../../../src/core/policy';
import { validateCatalog, type PolicyDocument } from '../../../src/registry';
import { writeTree } from '../../helpers/fs-tree';
import { REPO_ROOT } from '../../helpers/repo-root';

const DIST = join(REPO_ROOT, 'dist');
const bundled = validateCatalog(join(REPO_ROOT, 'catalog')).policies;
const now = () => new Date(Date.UTC(2026, 11, 8, 9, 0, 0));
const project = (files: Record<string, string> = {}) => writeTree({ 'package.json': '{"name":"demo","version":"1.0.0"}\n', '.syntra/.keep': '', ...files }, 'tighten-project-');

function packSource(policy: string[]): string {
  const manifest = ['apiVersion: pack.syntra/v1', 'id: acme-guard', 'name: Acme guard', 'version: 1.0.0', 'description: Command restrictions of the Acme team.', 'license: MIT', 'compatibility:', '  toolkit: ">=2.0.0 <3.0.0"', ...policy, ''];
  return writeTree({ 'pack.yaml': manifest.join('\n') }, 'tighten-pack-');
}

describe('project policy file (.syntra/policy.json)', () => {
  it('should keep the bundled policies when there is no file', () => {
    expect(effectivePolicies(project(), bundled)).toEqual(bundled);
    expect(digestWithProjectPolicy(project(), 'sha256:x')).toBe('sha256:x');
  });

  it('should add the project restrictions after every bundled policy', () => {
    const root = project({ [PROJECT_POLICY]: JSON.stringify({ protectedBranches: ['release/*'], secretFiles: ['.env*'] }) });
    const policies = effectivePolicies(root, bundled);
    expect(policies.slice(0, bundled.length)).toEqual(bundled);
    expect(policies.at(-1)).toMatchObject({ id: 'policy.project-file', layer: 'project' });
    const engine = new PolicyEngine(policies);
    expect(engine.evaluate({ type: 'command', command: 'git push origin release/2' }).effect).toBe('ask');
    expect(digestWithProjectPolicy(root, 'sha256:x')).not.toBe('sha256:x');
  });

  it('should refuse a file that tries to loosen the policy, or cannot be read', () => {
    const loosen = project({ [PROJECT_POLICY]: JSON.stringify({ allow: ['git push * main *'] }) });
    expect(() => effectivePolicies(loosen, bundled)).toThrow(/\.syntra\/policy\.json is refused: .*"allow" would loosen the command policy/);
    const broken = project({ [PROJECT_POLICY]: '{ protectedBranches: ' });
    expect(() => effectivePolicies(broken, bundled)).toThrow(/\.syntra\/policy\.json is not valid JSON/);
  });

  it('should write the restrictions into the generated hook policies and stop setup on a refused file', () => {
    const root = project({ [PROJECT_POLICY]: JSON.stringify({ databaseClients: ['psql'] }) });
    const setup = runSetup({ root, adapters: ['claude-code'], distDir: DIST, now });
    const file = setup.plan.changes.map((change) => change.path).find((path) => path.endsWith('policies.json'))!;
    const written = JSON.parse(readFileSync(join(root, file), 'utf8')) as PolicyDocument[];
    expect(written.map((policy) => policy.id)).toEqual([...bundled.map((policy) => policy.id), 'policy.project-file']);
    const refused = project({ [PROJECT_POLICY]: JSON.stringify({ disable: ['safety.no-destructive-unapproved'] }) });
    expect(() => runSetup({ root: refused, adapters: ['claude-code'], distDir: DIST, now })).toThrow(/would loosen the command policy/);
  });
});

describe('pack policy section (pack.yaml policy)', () => {
  it('should install a pack that adds restrictions, show them, and apply them in setup', async () => {
    const root = project();
    const preview = withPackPolicy(await previewPack(root, packSource(['policy:', '  productionHosts:', '    - "*.prod.example"'])));
    expect(preview.problems).toEqual([]);
    expect(preview.notes.join('\n')).toContain('adds command restrictions (ask only): productionHosts: *.prod.example');
    installPack(root, preview, 'Test Person', now());
    const policies = effectivePolicies(root, bundled);
    expect(policies.at(-1)).toMatchObject({ id: 'policy.pack.acme-guard', layer: 'organization' });
    expect(new PolicyEngine(policies).evaluate({ type: 'command', command: 'ssh app@db.prod.example' }).effect).toBe('ask');
  });

  it('should refuse a pack whose policy section tries to loosen the policy', async () => {
    const preview = withPackPolicy(await previewPack(project(), packSource(['policy:', '  allow:', '    - "rm -rf *"', '  protectedBranches:', '    - "!main"'])));
    expect(preview.problems.join('\n')).toContain('pack.yaml policy: "allow" would loosen the command policy');
    expect(preview.problems.join('\n')).toContain('negated pattern');
  });
});
