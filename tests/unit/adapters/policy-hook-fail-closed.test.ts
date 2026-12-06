import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { actionsFromHookInput, payloadProblem, policiesProblem, runHook, type HookResponse } from '../../../src/adapters/hook-runtime/policy-check';
import { validateCatalog } from '../../../src/registry';
import { REPO_ROOT } from '../../helpers/repo-root';

/**
 * The hook must never turn an action it could not check into an allow: malformed payloads, payloads
 * of a checked tool without the fields the policy reads, and missing or broken policies all block.
 */
let policiesPath: string;
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'hook-fail-closed-'));
  policiesPath = join(dir, 'policies.json');
  writeFileSync(policiesPath, JSON.stringify(validateCatalog(join(REPO_ROOT, 'catalog')).policies));
});

function decisionOf(response: HookResponse): string | undefined {
  if (!response.stdout) return undefined;
  return (JSON.parse(response.stdout) as { hookSpecificOutput: { permissionDecision: string } }).hookSpecificOutput.permissionDecision;
}

function reasonOf(response: HookResponse): string {
  return (JSON.parse(response.stdout) as { hookSpecificOutput: { permissionDecisionReason: string } }).hookSpecificOutput.permissionDecisionReason;
}

function policiesFile(content: string): string {
  const path = join(mkdtempSync(join(dir, 'p-')), 'policies.json');
  writeFileSync(path, content);
  return path;
}

describe('policy hook: unreadable payloads are blocked', () => {
  it.each([
    ['not JSON', 'not json'],
    ['empty stdin', ''],
    ['JSON null', 'null'],
    ['a JSON array', '[]'],
    ['a JSON string', '"Bash"'],
    ['no tool_name', JSON.stringify({ tool_input: { command: 'ls' } })],
    ['an empty tool_name', JSON.stringify({ tool_name: '', tool_input: {} })],
    ['a numeric tool_name', JSON.stringify({ tool_name: 7, tool_input: {} })],
    ['tool_input as a string', JSON.stringify({ tool_name: 'Bash', tool_input: 'rm -rf /' })],
    ['tool_input as an array', JSON.stringify({ tool_name: 'Write', tool_input: ['a', 'b'] })],
    ['Bash without command', JSON.stringify({ tool_name: 'Bash', tool_input: {} })],
    ['Bash with a numeric command', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 42 } })],
    ['Bash with a mixed command array', JSON.stringify({ tool_name: 'Bash', tool_input: { command: ['rm', 1] } })],
    ['Write without file_path', JSON.stringify({ tool_name: 'Write', tool_input: { content: 'x' } })],
    ['Write without content', JSON.stringify({ tool_name: 'Write', tool_input: { file_path: 'a.ts' } })],
    ['Edit without new_string', JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: 'a.ts', old_string: 'x' } })],
    ['MultiEdit without edits', JSON.stringify({ tool_name: 'MultiEdit', tool_input: { file_path: 'a.ts' } })],
    ['NotebookEdit without notebook_path', JSON.stringify({ tool_name: 'NotebookEdit', tool_input: { new_source: 'x' } })],
    ['apply_patch without a patch', JSON.stringify({ tool_name: 'apply_patch', tool_input: {} })],
  ])('should deny on Claude Code and block on Codex for %s', (_label, stdin) => {
    const claude = runHook('claude-code', stdin, policiesPath);
    const codex = runHook('codex', stdin, policiesPath);

    expect(claude.exitCode).toBe(0);
    expect(decisionOf(claude)).toBe('deny');
    expect(reasonOf(claude)).toContain('syntra.policy-hook-error');
    expect(codex.exitCode).toBe(2);
    expect(codex.stderr).toContain('Syntra policy hook error');
  });

  it('should not echo the payload in the error, since it can hold the content being written', () => {
    const secret = `${'AKIA'}${'QWERTYUIOPASDFGH'}`;
    const response = runHook('claude-code', `{"tool_name":"Write","tool_input":{"content":"${secret}"`, policiesPath);

    expect(decisionOf(response)).toBe('deny');
    expect(response.stdout).not.toContain(secret);
    expect(response.stdout).toContain('not valid JSON');
  });
});

describe('policy hook: missing or broken policies are blocked', () => {
  const harmless = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npm test' } });

  it.each([
    ['a missing file', () => join(dir, 'absent', 'policies.json')],
    ['invalid JSON', () => policiesFile('{')],
    ['an object instead of a list', () => policiesFile('{}')],
    ['an empty list', () => policiesFile('[]')],
    ['a policy without rules', () => policiesFile(JSON.stringify([{ id: 'policy.safety', layer: 'mandatory' }]))],
    ['an unknown layer', () => policiesFile(JSON.stringify([{ id: 'policy.safety', layer: 'root', rules: [] }]))],
    ['no mandatory policy', () => policiesFile(JSON.stringify([{ id: 'policy.p', layer: 'project', rules: [] }]))],
    ['an invalid rule regex', () => policiesFile(JSON.stringify([{ id: 'p', layer: 'mandatory', rules: [{ id: 'r', effect: 'deny', description: 'd', match: { commandRegex: ['('] } }] }]))],
  ])('should block a harmless command when policies.json is %s', (_label, path) => {
    expect(decisionOf(runHook('claude-code', harmless, path()))).toBe('deny');
    expect(runHook('codex', harmless, path()).exitCode).toBe(2);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('should block when policies.json cannot be read', () => {
    const path = policiesFile('[]');
    writeFileSync(path, JSON.stringify(validateCatalog(join(REPO_ROOT, 'catalog')).policies));
    chmodSync(path, 0o000);
    try {
      expect(decisionOf(runHook('claude-code', harmless, path))).toBe('deny');
    } finally {
      chmodSync(path, 0o600);
    }
  });

  it('should name what is wrong with the policies', () => {
    expect(policiesProblem([])).toBe('policies.json holds no policies');
    expect(policiesProblem([{ id: 'p', layer: 'project', rules: [] }])).toBe('policies.json has no mandatory policy');
    expect(policiesProblem([{ id: 'p', layer: 'mandatory', rules: [] }])).toBeNull();
  });
});

describe('policy hook: allow, deny and not covered stay distinct', () => {
  it('should stay silent for a checked harmless action (policy allow)', () => {
    expect(runHook('claude-code', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npm test' } }), policiesPath)).toEqual({ exitCode: 0, stdout: '', stderr: '' });
  });

  it('should stay silent for tools the policy does not cover, leaving the decision to the host', () => {
    const response = runHook('claude-code', JSON.stringify({ tool_name: 'WebFetch', tool_input: { url: 'https://example.com' } }), policiesPath);

    expect(response).toEqual({ exitCode: 0, stdout: '', stderr: '' });
    expect(payloadProblem({ tool_name: 'WebFetch', tool_input: { url: 'https://example.com' } })).toBeNull();
  });

  it('should deny a policy match with the rule, not as a hook error', () => {
    const response = runHook('claude-code', JSON.stringify({ tool_name: 'Write', tool_input: { file_path: '.syntra/gates.json', content: '{}' } }), policiesPath);

    expect(decisionOf(response)).toBe('deny');
    expect(reasonOf(response)).toContain('safety.runtime-state-write');
    expect(reasonOf(response)).not.toContain('syntra.policy-hook-error');
  });
});

describe('policy hook: NotebookEdit', () => {
  it('should check a notebook edit as a write to the notebook path', () => {
    expect(actionsFromHookInput({ tool_name: 'NotebookEdit', tool_input: { notebook_path: 'a.ipynb', new_source: 'x = 1' } })).toEqual([
      { type: 'write', path: 'a.ipynb', content: 'x = 1' },
    ]);
    expect(actionsFromHookInput({ tool_name: 'NotebookEdit', tool_input: { notebook_path: 'a.ipynb', edit_mode: 'delete' } })).toEqual([
      { type: 'write', path: 'a.ipynb', content: '' },
    ]);
  });

  it('should deny a notebook cell that writes a private key', () => {
    const source = `-----BEGIN ${'RSA'} PRIVATE KEY-----`;
    const response = runHook('claude-code', JSON.stringify({ tool_name: 'NotebookEdit', tool_input: { notebook_path: 'a.ipynb', new_source: source } }), policiesPath);

    expect(decisionOf(response)).toBe('deny');
    expect(reasonOf(response)).toContain('safety.no-secret-write');
  });
});

describe('policy hook: path spelling does not sidestep path rules', () => {
  const write = (cwd: string, filePath: string) => runHook('claude-code', JSON.stringify({ cwd, tool_name: 'Write', tool_input: { file_path: filePath, content: '{}' } }), policiesPath);

  it('should resolve .. before matching', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'hook-dotdot-'));
    expect(decisionOf(write(cwd, 'src/../.syntra/gates.json'))).toBe('deny');
    expect(decisionOf(write(cwd, join(cwd, 'src', '..', '.syntra', 'gates.json')))).toBe('deny');
    expect(write(cwd, 'src/../src/a.ts').stdout).toBe('');
  });

  it.skipIf(process.platform === 'win32')('should follow a link inside the project to the path it names', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'hook-link-'));
    mkdirSync(join(cwd, '.syntra'));
    symlinkSync('.syntra', join(cwd, 'state'));
    mkdirSync(join(cwd, '.git', 'hooks'), { recursive: true });
    symlinkSync(join('.git', 'hooks'), join(cwd, 'h'));

    expect(decisionOf(write(cwd, 'state/gates.json'))).toBe('deny');
    expect(decisionOf(write(cwd, 'h/pre-commit'))).toBe('ask');
  });
});
