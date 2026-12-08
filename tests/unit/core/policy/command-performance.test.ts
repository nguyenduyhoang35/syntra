import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { PolicyEngine } from '../../../../src/core/policy';
import { validateCatalog } from '../../../../src/registry';
import { writeTree } from '../../../helpers/fs-tree';
import { REPO_ROOT } from '../../../helpers/repo-root';

const BUDGET_MS = 100;

describe('command matcher — performance', () => {
  const engine = new PolicyEngine(validateCatalog(join(REPO_ROOT, 'catalog')).policies);
  const longScript = Array.from({ length: 400 }, (_, at) => `echo "step ${at}" && test -f file${at} || mkdir -p out/${at}`).join('\n');
  const project = writeTree({
    'package.json': JSON.stringify({ scripts: { build: 'tsc -p . && node scripts/copy.js', test: 'vitest run', ci: 'npm run build && npm test' } }),
    'scripts/release.sh': `#!/usr/bin/env bash\nset -euo pipefail\n${longScript}\n`,
    '.git/config': '[alias]\n\tst = status\n\tlg = log --oneline --graph\n',
  });
  const home = writeTree({ '.gitconfig': '[alias]\n\tco = checkout\n' });
  const commands = [
    'ls -la',
    'git status && git diff --stat',
    'git push --force-with-lease origin feature/x',
    "git commit -m \"$(cat <<'EOF'\nfix: x\n\nbody\nEOF\n)\"",
    'npm run ci',
    'npm test -- --run tests/unit',
    './scripts/release.sh',
    'bash scripts/release.sh',
    'git st',
    'git lg -n 5',
    'git co feature/x',
    'for f in a b c d e f g h i j k l m n o p q; do git push origin $f; done',
    'find . -name "*.ts" -exec grep -l TODO {} +',
    'sudo -u ci env A=1 B=2 nice -n 5 timeout 60 bash -lc "npm run build && npm test"',
    "bash -c \"bash -c 'bash -c \\\"echo deep\\\"'\"",
    `${'echo x | '.repeat(50)}cat`,
    longScript,
  ];

  it(`should check each command in under ${BUDGET_MS} ms (median)`, () => {
    const context = { cwd: project, env: { HOME: home } };
    for (const text of commands) engine.evaluate({ type: 'command', command: text }, context);
    const times = commands.map((text) => {
      const start = performance.now();
      engine.evaluate({ type: 'command', command: text }, context);
      return performance.now() - start;
    });
    const median = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
    expect(median).toBeLessThan(BUDGET_MS);
  });
});
