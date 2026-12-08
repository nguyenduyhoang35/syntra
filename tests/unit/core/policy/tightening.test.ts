import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PolicyEngine, type PolicyAction } from '../../../../src/core/policy';
import { parseTightening, tighteningPolicy, type PolicyTightening } from '../../../../src/core/policy/tightening';
import { validateCatalog, type PolicyDocument } from '../../../../src/registry';
import { REPO_ROOT } from '../../../helpers/repo-root';

const bundled = validateCatalog(join(REPO_ROOT, 'catalog')).policies;
const source = { id: 'policy.project-file', layer: 'project' as const, rulePrefix: 'project-file', label: '.syntra/policy.json' };

function tightened(section: Record<string, unknown>): PolicyEngine {
  const { tightening, problems } = parseTightening(section, 'policy.json');
  expect(problems).toEqual([]);
  return new PolicyEngine([...bundled, tighteningPolicy(tightening, source)!]);
}

const command = (text: string): PolicyAction => ({ type: 'command', command: text });
const base = new PolicyEngine(bundled);

describe('policy tightening — what the loader refuses', () => {
  const problemsOf = (value: unknown) => parseTightening(value, 'policy.json').problems.join('\n');

  it.each([
    ['allow', { allow: ['git push * main *'] }],
    ['allowCommands', { allowCommands: ['rm -rf dist'] }],
    ['effect', { effect: 'allow' }],
    ['rules', { rules: [{ id: 'x', effect: 'allow' }] }],
    ['disable', { disable: ['safety.no-destructive-unapproved'] }],
    ['disabledRules', { disabledRules: ['safety.publish-approval'] }],
    ['remove', { remove: ['project.rollback'] }],
    ['exclude', { exclude: ['main'] }],
    ['exceptions', { exceptions: ['.env.example'] }],
    ['override', { override: { 'safety.no-secret-write': 'ask' } }],
    ['mandatory', { mandatory: [] }],
    ['layer', { layer: 'mandatory' }],
    ['policies', { policies: [] }],
    ['unprotectedBranches', { unprotectedBranches: ['main'] }],
    ['skipHosts', { skipHosts: ['db.prod.example'] }],
    ['ignoreSecrets', { ignoreSecrets: ['.env'] }],
    ['trustedHosts', { trustedHosts: ['db.prod.example'] }],
    ['bypass', { bypass: true }],
    ['downgrade', { downgrade: { deny: 'ask' } }],
    ['safeCommands', { safeCommands: ['psql *'] }],
  ])('should refuse "%s" as an attempt to loosen the policy', (key, value) => {
    expect(problemsOf(value)).toContain(`"${key}" would loosen the command policy`);
  });

  it('should refuse unknown keys instead of ignoring them', () => {
    expect(problemsOf({ protectedBranch: ['release/*'] })).toContain('unknown key "protectedBranch"');
  });

  it('should refuse negated patterns, objects with an effect, non-lists and patterns that match everything', () => {
    expect(problemsOf({ protectedBranches: ['!main'] })).toContain('negated pattern');
    expect(problemsOf({ secretFiles: ['!.env.example'] })).toContain('negated pattern');
    expect(problemsOf({ protectedBranches: [{ name: 'main', effect: 'allow' }] })).toContain('every entry must be a string');
    expect(problemsOf({ protectedBranches: 'release/*' })).toContain('must be a list of strings');
    expect(problemsOf({ productionHosts: ['*'] })).toContain('is not a host name or glob');
    expect(problemsOf({ databaseWriteCommands: ['* *'] })).toContain('is not a command token glob');
    expect(problemsOf({ secretFiles: ['**'] })).toContain('is not a project-relative glob');
    expect(problemsOf({ secretFiles: ['../outside/.env'] })).toContain('is not a project-relative glob');
    expect(problemsOf({ protectedBranches: ['--force'] })).toContain('is not a branch name or glob');
    expect(problemsOf({ databaseClients: ['psql; rm -rf /'] })).toContain('is not a program name');
    expect(problemsOf([])).toContain('must be an object');
    expect(problemsOf({ secretFiles: Array.from({ length: 101 }, (_, index) => `s${index}`) })).toContain('more than 100 entries');
    expect(problemsOf({ secretFiles: [`${'a'.repeat(201)}`] })).toContain('longer than 200 characters');
  });

  it('should accept a valid section and add nothing for empty lists', () => {
    const { tightening, problems } = parseTightening({ protectedBranches: [' release/* ', 'release/*'], secretFiles: [] }, 'policy.json');
    expect(problems).toEqual([]);
    expect(tightening.protectedBranches).toEqual(['release/*']);
    const empty: PolicyTightening = { protectedBranches: [], productionHosts: [], databaseWriteCommands: [], databaseClients: [], secretFiles: [] };
    expect(tighteningPolicy(empty, source)).toBeNull();
  });
});

describe('policy tightening — the added rules', () => {
  const branches = tightened({ protectedBranches: ['release/*', 'develop'] });

  it.each([
    'git push origin release/1.5',
    'git push --forc origin +release/1.5',
    'git push origin HEAD:release/1.5',
    'git push origin feature/x:refs/heads/develop',
    'git push origin :release/1.5',
    'git push origin --delete develop',
    'git push --mirror origin',
    'git push origin $BRANCH',
    'git branch -D release/1.5',
    'git branch -df develop',
    'git branch develop --delete',
    'git branch -f develop HEAD~3',
    'git branch -m old release/2',
    'git checkout -B develop origin/main',
    'git switch -C release/2',
    'git switch --force-create=develop',
    'git update-ref refs/heads/develop HEAD',
    'sudo -u ci git push origin develop',
    "bash -c 'git push origin release/9'",
  ])('should ask before "%s"', (text) => {
    expect(branches.evaluate(command(text)).effect).not.toBe('allow');
  });

  it.each(['git push origin feature/x', 'git branch -d feature/x', 'git checkout develop', 'git switch -c feature/release-notes'])('should leave "%s" alone', (text) => {
    expect(branches.evaluate(command(text)).effect).toBe('allow');
  });

  it('should explain the restriction with its source', () => {
    const decision = branches.evaluate(command('git push origin release/1.5'));
    expect(decision.matches.map((match) => match.ruleId)).toContain('project-file.protected-branch-push');
    expect(decision.matches.find((match) => match.ruleId === 'project-file.protected-branch-push')!.description).toContain('(from .syntra/policy.json)');
  });

  it('should ask before commands that name a production host, and not for look-alikes', () => {
    const hosts = tightened({ productionHosts: ['*.prod.example', '10.20.30.40'] });
    for (const text of ['ssh deploy@db.prod.example', 'psql -h DB.PROD.EXAMPLE -c "select 1"', 'git push ssh://git@git.prod.example/app.git main', 'curl http://10.20.30.40:8080/health']) {
      expect(hosts.evaluate(command(text)).effect).toBe('ask');
    }
    for (const text of ['ssh deploy@db.staging.example', 'curl http://10.20.30.401/x', 'echo prod.example.org']) {
      expect(hosts.evaluate(command(text)).effect).toBe('allow');
    }
  });

  it('should ask before named database write commands, also through scripts and wrappers', () => {
    const db = tightened({ databaseWriteCommands: ['npm run db:migrate *', 'liquibase * update *'] });
    for (const text of ['npm run db:migrate', 'npm run db:migrate -- --env prod', 'timeout 60 liquibase --url x update', "sh -c 'npm run db:migrate'"]) {
      expect(db.evaluate(command(text)).effect).toBe('ask');
    }
    expect(db.evaluate(command('npm run db:status')).effect).toBe('allow');
  });

  it('should ask when a database client writes or reads statements it cannot see, and allow visible reads', () => {
    const db = tightened({ databaseClients: ['psql', 'mysql'] });
    const asks = [
      'psql -h db -c "UPDATE accounts SET active = 0 WHERE id = 1"',
      'psql -h db -c "insert into t values (1)"',
      "mysql -h db app <<'EOF'\ncall archive_orders();\nEOF",
      'mysql -h db app --execute "source deploy.sql" @deploy.sql',
      'psql -h db -f migrate.sql',
      'psql -h db < dump.sql',
      'cat change.sql | psql -h db',
      '/usr/bin/psql -h db -c "delete from t where id = 1"',
    ];
    for (const text of asks) expect(db.evaluate(command(text)).effect, text).toBe('ask');
    for (const text of ['psql -h db -c "select count(*) from t where id = 1"', "mysql -h db app <<'EOF'\nselect 1;\nEOF", 'echo psqlx']) {
      expect(db.evaluate(command(text)).effect, text).toBe('allow');
    }
  });

  it('should ask before reading secret files through tools or commands', () => {
    const secrets = tightened({ secretFiles: ['.env*', 'config/*.key'] });
    for (const path of ['.env', '.env.local', 'apps/web/.env.production', 'config/server.key']) {
      expect(secrets.evaluate({ type: 'read', path }).effect, path).toBe('ask');
    }
    for (const text of ['cat .env', 'cat ./apps/web/.env.local', 'source .env', 'grep KEY <.env', 'cp config/server.key /tmp/x', 'node -e "1" "$(cat .env)"']) {
      expect(secrets.evaluate(command(text)).effect, text).toBe('ask');
    }
    expect(secrets.evaluate({ type: 'read', path: 'src/environment.ts' }).effect).toBe('allow');
    expect(secrets.evaluate(command('cat src/environment.ts')).effect).toBe('allow');
  });

  it('should ask before writing or editing secret files through tools or commands', () => {
    const secrets = tightened({ secretFiles: ['.env*', 'config/*.key'] });
    for (const path of ['.env', '.env.local', 'apps/web/.env.production', 'config/server.key']) {
      expect(secrets.evaluate({ type: 'write', path, content: 'API_URL=http://localhost' }).effect, path).toBe('ask');
    }
    for (const text of ['echo "A=1" > .env', 'echo "A=1" >> apps/web/.env.local', 'cp .env.example .env', 'tee config/server.key < key']) {
      expect(secrets.evaluate(command(text)).effect, text).toBe('ask');
    }
    expect(secrets.evaluate({ type: 'write', path: 'src/environment.ts', content: 'export {}' }).effect).toBe('allow');
    expect(secrets.evaluate({ type: 'write', path: 'docs/env.md', content: 'text' }).effect).toBe('allow');
  });
});

describe('policy tightening — only ever narrows', () => {
  it('should add only ask rules, and keep every bundled decision at least as strict', () => {
    const { tightening } = parseTightening(
      { protectedBranches: ['release/*'], productionHosts: ['db.prod.example'], databaseWriteCommands: ['make migrate *'], databaseClients: ['psql'], secretFiles: ['.env*'] },
      'policy.json',
    );
    const added = tighteningPolicy(tightening, source)!;
    expect(added.rules.every((rule) => rule.effect === 'ask')).toBe(true);
    const engine = new PolicyEngine([...bundled, added]);
    const strictness = { allow: 0, ask: 1, deny: 2 };
    const actions: PolicyAction[] = [
      command('git push --force origin main'),
      command('rm -rf dist'),
      command('npm publish'),
      { type: 'write', path: '.syntra/policy.json', content: '{}' },
      { type: 'write', path: 'src/a.ts', content: 'const key = "AKIAABCDEFGHIJKLMNOP";' },
      command('ls'),
    ];
    for (const action of actions) {
      expect(strictness[engine.evaluate(action).effect]).toBeGreaterThanOrEqual(strictness[base.evaluate(action).effect]);
    }
  });

  it('should leave the bundled policies untouched', () => {
    const before = JSON.stringify(bundled);
    const { tightening } = parseTightening({ protectedBranches: ['release/*'] }, 'policy.json');
    const documents: PolicyDocument[] = [...bundled, tighteningPolicy(tightening, source)!];
    expect(documents).toHaveLength(bundled.length + 1);
    expect(JSON.stringify(bundled)).toBe(before);
  });
});
