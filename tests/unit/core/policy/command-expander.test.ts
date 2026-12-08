import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeCommand, matchesTokenGlob } from '../../../../src/core/policy';
import { UNKNOWN } from '../../../../src/core/policy/shell-text';
import { writeTree } from '../../../helpers/fs-tree';

const U = UNKNOWN;
const home = writeTree({ 'w/s.sh': 'git reset --hard\n' });
const project = writeTree({
  'scripts/clean.sh': 'rm -rf dist\n',
  'scripts/shebang-only': '#!/bin/bash',
  'scripts/env-s': '#!/usr/bin/env -S bash -e\ngit reset --hard\n',
  'scripts/env-bare': '#!/usr/bin/env\ngit reset --hard\n',
  'package.json': JSON.stringify({ scripts: { clean: 'rm -rf dist' } }),
});
writeFileSync(join(project, 'scripts', 'blob'), Buffer.from([0, 1, 2]));
const context = { cwd: project, env: { HOME: home } };
const has = (text: string, tokens: string[], ctx = context) => analyzeCommand(text, ctx).segments.some((segment) => JSON.stringify(segment) === JSON.stringify(tokens));
const unchecked = (text: string, ctx: Parameters<typeof analyzeCommand>[1] = context) => analyzeCommand(text, ctx).unchecked;

describe('analyzeCommand', () => {
  it('should keep the old segments and add the followed ones', () => {
    const analysis = analyzeCommand('sudo bash -c "rm -rf x"');
    expect(analysis.segments).toEqual([
      ['rm', '-rf', 'x'],
      ['sudo', 'bash', '-c', 'rm -rf x'],
      ['bash', '-c', 'rm -rf x'],
    ]);
    expect(analysis.texts).toEqual(['rm -rf x']);
    expect(analysis.unchecked).toEqual([]);
  });

  it('should follow directory changes', () => {
    expect(has('cd ~/w && ./s.sh', ['git', 'reset', '--hard'])).toBe(true);
    expect(has('cd scripts; cd; cd w; ./s.sh', ['git', 'reset', '--hard'])).toBe(true);
    expect(unchecked('cd -; ./x.sh')).toEqual(['runs ./x.sh from a directory that is only known when it runs']);
    expect(unchecked('pushd scripts && popd && ./x.sh')).toHaveLength(1);
    expect(unchecked('cd ~/w && ./s.sh', { cwd: project, env: {} })).toHaveLength(1);
    expect(unchecked('cd; ./s.sh', { cwd: project, env: {} })).toHaveLength(1);
    expect(has('env -C scripts ./clean.sh', ['rm', '-rf', 'dist'])).toBe(true);
  });

  it('should follow shells started in every way', () => {
    expect(has("watch 'git reset --hard'", ['git', 'reset', '--hard'])).toBe(true);
    expect(has('bash -- scripts/clean.sh', ['rm', '-rf', 'dist'])).toBe(true);
    expect(has('bash -x scripts/clean.sh', ['rm', '-rf', 'dist'])).toBe(true);
    expect(has("bash --rcfile x -c 'git reset --hard'", ['git', 'reset', '--hard'])).toBe(true);
    expect(has("echo 'git reset --hard' | bash -s arg", ['git', 'reset', '--hard'])).toBe(true);
    expect(has("cat <<'EOF' | sh\ngit reset --hard\nEOF", ['git', 'reset', '--hard'])).toBe(true);
    expect(has('bash -c "$(echo rm) -rf x"', ['rm', '-rf', 'x'])).toBe(true);
    expect(unchecked("bash -c ''")).toEqual([]);
    expect(unchecked('bash -c')).toEqual([]);
    expect(unchecked('bash')).toEqual([]);
    expect(unchecked('git diff | sh')).toEqual(['pipes the output of git into a shell']);
    expect(unchecked('< script.sh | sh')).toEqual(['pipes the output of a command into a shell']);
  });

  it('should only follow files run by path that are shell scripts', () => {
    expect(unchecked('./scripts/shebang-only')).toEqual([]);
    expect(has('./scripts/env-s', ['git', 'reset', '--hard'])).toBe(true);
    expect(has('./scripts/env-bare', ['git', 'reset', '--hard'])).toBe(false);
    expect(unchecked('./scripts/blob')).toEqual([]);
    expect(unchecked('source')).toEqual([]);
  });

  it('should follow wrappers, find, toolkit and package runners', () => {
    expect(has('xargs', ['xargs'])).toBe(true);
    expect(has("find . -exec rm -rf '{}'", ['rm', '-rf', '{}'])).toBe(true);
    expect(has('npx', ['npx'])).toBe(true);
    expect(has("npx -c 'git reset --hard'", ['git', 'reset', '--hard'])).toBe(true);
    expect(has('npm exec -- git reset --hard', ['git', 'reset', '--hard'])).toBe(true);
    expect(has('node bin/create-syntra.js context run -- git reset --hard', ['git', 'reset', '--hard'])).toBe(true);
    expect(has('create-syntra context run --', ['create-syntra', 'context', 'run', '--'])).toBe(true);
    expect(has('node script.js', ['node', 'script.js'])).toBe(true);
    expect(has('node', ['node'])).toBe(true);
    expect(has('npm run clean', ['rm', '-rf', 'dist'])).toBe(true);
    expect(has('npm exec', ['npm', 'exec'])).toBe(true);
  });

  it('should run every value of long loops and treat the rest as unknown', () => {
    const values = Array.from({ length: 20 }, (_, at) => `b${at}`).join(' ');
    const analysis = analyzeCommand(`for b in ${values}; do git push origin $b; done`);
    for (let at = 0; at < 16; at += 1) expect(analysis.segments).toContainEqual(['git', 'push', 'origin', `b${at}`]);
    expect(analysis.segments).not.toContainEqual(['git', 'push', 'origin', 'b17']);
    expect(analysis.segments).toContainEqual(['git', 'push', 'origin', U]);
  });

  it('should report a parser failure as unchecked', () => {
    const env = Object.defineProperty({}, 'HOME', {
      get(): string {
        throw new Error('boom');
      },
    });
    expect(analyzeCommand('ok', { cwd: project, env }).unchecked).toEqual(['could not be parsed']);
  });
});

describe('matchesTokenGlob with unknown values', () => {
  it('should let an unknown token stand for any number of tokens', () => {
    expect(matchesTokenGlob('git push * --force *', ['git', U])).toBe(true);
    expect(matchesTokenGlob('rm * -*r* *', ['rm', U])).toBe(true);
    expect(matchesTokenGlob('git push', ['git', 'push', U])).toBe(true);
    expect(matchesTokenGlob('git push * main *', ['git', 'commit', U])).toBe(false);
  });

  it('should match a partly unknown token when some value of it matches', () => {
    expect(matchesTokenGlob('rm * -*r* *', ['rm', `-${U}`, 'x'])).toBe(true);
    expect(matchesTokenGlob('git push * main *', ['git', 'push', 'origin', `feature/${U}`])).toBe(false);
    expect(matchesTokenGlob('git push * main *', ['git', 'push', 'origin', `ma${U}`])).toBe(true);
    expect(matchesTokenGlob('git push * MAIN *', ['git', 'push', 'origin', `Ma${U}n`], true)).toBe(true);
    expect(matchesTokenGlob('a*b', [`${U}c`])).toBe(false);
    expect(matchesTokenGlob('*x*', [`a${U}b`])).toBe(true);
  });
});
