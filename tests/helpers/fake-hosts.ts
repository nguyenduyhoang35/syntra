import { chmodSync, copyFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { writeTree } from './fs-tree';
import { REPO_ROOT } from './repo-root';

/**
 * Puts fake `codex` and `claude` programs (tests/helpers/fake-host.cjs) in a new directory first on
 * PATH, ahead of `originalPath`. The caller restores PATH after the test.
 */
export function installFakeHosts(originalPath: string | undefined): void {
  const bin = writeTree({});
  for (const name of ['codex', 'claude']) {
    copyFileSync(join(REPO_ROOT, 'tests', 'helpers', 'fake-host.cjs'), join(bin, name));
    chmodSync(join(bin, name), 0o755);
  }
  process.env.PATH = `${bin}${delimiter}${originalPath}`;
}
