import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../helpers/repo-root';

/**
 * safety.no-telemetry and docs/security/PRIVACY.md: the toolkit opens network connections only in the
 * places listed there. A new one fails here until it is added to PRIVACY.md and to this list.
 */
const ALLOWED: Record<string, string> = {
  'src/app/packs.ts': 'pack add/update from a registry the person configured',
  'src/quality/runtime-gates.ts': 'journey gate: waits for the project server the person configured (usually localhost)',
};

const NETWORK_API = /\bfetch\(|from 'node:(?:http|https|http2|net|tls|dgram)'|require\('(?:node:)?(?:http|https|http2|net|tls|dgram)'\)|\bnew WebSocket\(/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe('network boundary', () => {
  it('should open network connections only where PRIVACY.md says', () => {
    const using = sources(join(REPO_ROOT, 'src'))
      .filter((path) => NETWORK_API.test(readFileSync(path, 'utf8')))
      .map((path) => relative(REPO_ROOT, path).split('\\').join('/'));

    expect(using.sort()).toEqual(Object.keys(ALLOWED).sort());
  });

  it('should list every allowed place in PRIVACY.md', () => {
    const privacy = readFileSync(join(REPO_ROOT, 'docs', 'security', 'PRIVACY.md'), 'utf8');
    for (const path of Object.keys(ALLOWED)) expect(privacy).toContain(path);
  });
});
