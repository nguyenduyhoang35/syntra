import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../helpers/repo-root';

/** Supply-chain rules for the GitHub workflows, and the shape of the only publish path. */
const DIR = join(REPO_ROOT, '.github', 'workflows');
const workflows = readdirSync(DIR).filter((file) => file.endsWith('.yml')).map((file) => ({ file, text: readFileSync(join(DIR, file), 'utf8') }));
const release = readFileSync(join(DIR, 'release.yml'), 'utf8');
const steps = release.split('\n').filter((line) => /^\s+- (run|uses):/.test(line)).map((line) => line.trim());

describe('workflows: supply chain', () => {
  it('should pin every action to a full commit', () => {
    const unpinned = workflows.flatMap(({ file, text }) => [...text.matchAll(/uses:\s*(\S+)/g)].map(([, ref]) => ref!).filter((ref) => !/@[0-9a-f]{40}$/.test(ref)).map((ref) => `${file}: ${ref}`));
    expect(unpinned).toEqual([]);
  });

  it('should give the token no more than read access at the top of every workflow', () => {
    for (const { file, text } of workflows) {
      expect(/^permissions:\s*(\{\}|\n {2}contents: read\n(?! ))/m.test(text), file).toBe(true);
    }
  });

  it('should use no stored secret, so no long-lived token can publish', () => {
    expect(workflows.filter(({ text }) => text.includes('secrets.')).map(({ file }) => file)).toEqual([]);
  });

  it('should request an OIDC token only in the release workflow', () => {
    expect(workflows.filter(({ text }) => text.includes('id-token: write')).map(({ file }) => file)).toEqual(['release.yml']);
  });
});

describe('workflows: the release workflow publishes only what the release check approved', () => {
  it('should take the channel from a fixed choice and pass it to commands only through the environment', () => {
    expect(release).toMatch(/type: choice\n\s+options: \[preview, beta, latest\]/);
    // An expression inside a run line is expanded into the script; an environment variable is not.
    expect(steps.filter((step) => /^- run:.*\$\{\{/.test(step))).toEqual([]);
  });

  it('should run only when started by hand, from main, in the protected environment', () => {
    expect(release).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:\n/m);
    expect(release).not.toMatch(/^\s+(push|pull_request|pull_request_target|release|schedule|workflow_run):/m);
    expect(release).toContain("if: github.ref == 'refs/heads/main'");
    expect(release).toContain('environment: npm-release');
  });

  it('should install without scripts, pass the release check, then publish with provenance', () => {
    const at = (prefix: string) => steps.findIndex((step) => step.startsWith(prefix));
    expect(at('- run: npm ci --ignore-scripts')).toBeGreaterThan(-1);
    expect(at('- run: npm run release:check -- --channel "$CHANNEL"')).toBeGreaterThan(at('- run: npm ci --ignore-scripts'));
    expect(at('- run: npm publish --provenance --ignore-scripts --tag "$CHANNEL"')).toBeGreaterThan(at('- run: npm run release:check -- --channel "$CHANNEL"'));
    expect(steps.filter((step) => step.includes('npm publish'))).toHaveLength(1);
    expect(release).toContain('fetch-depth: 0');
  });
});
