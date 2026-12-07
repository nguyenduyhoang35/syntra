import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stabilityOf, supportedCommands } from '../../../src/app/channel';
import { COMMANDS } from '../../../src/cli/args';
import { REPO_ROOT } from '../../helpers/repo-root';

/** docs/releases/RELEASE-ACCEPTANCE.md promises the Private Beta scope; it must be the code's. */
const page = readFileSync(join(REPO_ROOT, 'docs', 'releases', 'RELEASE-ACCEPTANCE.md'), 'utf8');
const section = page.slice(page.indexOf('## What "supported" means'), page.indexOf('What Syntra installs into a project'));
const firstWords = (text: string) => [...text.matchAll(/`([a-z][a-z-]*)[^`]*`/g)].map((match) => match[1]!);

describe('release acceptance page and channel scope', () => {
  it('should list exactly the supported commands in the scope table', () => {
    const table = section.slice(0, section.indexOf('Everything else'));
    const listed = new Set(firstWords(table.split('\n').filter((line) => line.startsWith('| ')).join('\n')));

    expect([...listed].sort()).toEqual(supportedCommands().sort());
  });

  it('should name every other command as experimental', () => {
    const experimental = firstWords(section.slice(section.indexOf('Everything else'), section.indexOf('They work')));

    expect(experimental.sort()).toEqual(COMMANDS.filter((command) => stabilityOf(command) === 'experimental').sort());
  });
});
