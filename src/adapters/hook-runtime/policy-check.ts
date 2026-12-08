import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { PolicyEngine, type PolicyAction, type PolicyDecision } from '../../core/policy';
import type { PolicyDocument } from '../../registry';
import { realPathLoose, touchesKeyDirectory } from '../../shared/key-location';

/**
 * PreToolUse hook runtime. Copied into projects as
 * self-contained `.cjs` files by the adapters; reads hook JSON from stdin (both hosts use stdin)
 * and the policies from the `policies.json` file next to it. No network, no dependencies.
 */
export type HookHost = 'claude-code' | 'codex';

export interface HookResponse {
  exitCode: number;
  stdout: string;
  stderr: string;
}

type HookInput = { tool_name?: unknown; tool_input?: unknown; cwd?: unknown } | null;

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'NotebookRead']);

/**
 * Project-relative path with forward slashes. Hosts may send absolute paths; `..` is resolved and
 * links are followed, so `src/../.syntra/x` or a link to `.git/hooks` meets the same path rules.
 */
function projectPath(path: string, cwd: string): string {
  return relative(realPathLoose(cwd), realPathLoose(resolve(cwd, path))).split('\\').join('/');
}

function filePathOf(toolInput: Record<string, unknown>, cwd: string): string {
  for (const key of ['file_path', 'notebook_path', 'path']) {
    const value = toolInput[key];
    if (typeof value === 'string') return projectPath(value, cwd);
  }
  return '';
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isStringArray = (value: unknown): boolean => Array.isArray(value) && value.every(isString);

/**
 * Fields each tool the hook checks must carry. A payload without them cannot be checked, so it is
 * blocked instead of being read as "nothing to check". Tools not listed here are not covered by the
 * policy: the hook stays silent and the host's own permission flow decides.
 */
const hasCommand = (input: Record<string, unknown>): boolean => isString(input.command) || isStringArray(input.command);
const REQUIRED_FIELDS: Record<string, (toolInput: Record<string, unknown>) => boolean> = {
  Bash: hasCommand,
  shell: hasCommand,
  Write: (input) => isString(input.file_path) && isString(input.content),
  Edit: (input) => isString(input.file_path) && isString(input.new_string),
  MultiEdit: (input) => isString(input.file_path) && Array.isArray(input.edits),
  NotebookEdit: (input) => isString(input.notebook_path),
  apply_patch: (input) => isString(input.command) || isString(input.input) || isString(input.patch),
};

/** Why a hook payload cannot be checked, or null when it can. */
export function payloadProblem(input: unknown): string | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return 'the hook payload is not a JSON object';
  const { tool_name: toolName, tool_input: toolInput } = input as Record<string, unknown>;
  if (!isString(toolName) || !toolName) return 'the hook payload has no tool_name';
  if (toolInput !== undefined && (typeof toolInput !== 'object' || toolInput === null || Array.isArray(toolInput))) {
    return `tool_input of ${toolName} is not an object`;
  }
  const hasFields = REQUIRED_FIELDS[toolName];
  if (hasFields && !hasFields(asRecord(toolInput))) return `tool_input of ${toolName} lacks the fields the policy checks`;
  return null;
}

/** Files named in a Codex patch (`*** Add File:`, `*** Update File:`, `*** Delete File:`, `*** Move to:`). */
export function patchPaths(patch: string): string[] {
  const paths = [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map((match) => match[1]!.trim());
  return [...new Set(paths)];
}

function shellQuote(token: string): string {
  return /^[\w@%+=:,./-]+$/.test(token) ? token : `'${token.replace(/'/g, `'\\''`)}'`;
}

/**
 * Converts a host hook payload into policy actions; unknown tools produce no actions.
 * Codex (verified on 0.171) reports shell commands as `Bash` with `tool_input.command` (string)
 * and file edits as `apply_patch` with the patch text also in `tool_input.command`.
 */
export function actionsFromHookInput(input: HookInput, fallbackCwd: string = process.cwd()): PolicyAction[] {
  const toolInput = asRecord(input?.tool_input);
  const cwd = typeof input?.cwd === 'string' ? input.cwd : fallbackCwd;
  const path = filePathOf(toolInput, cwd);

  // File tools that read (Claude Code): policies with `readPaths` apply to them (ADR-016).
  if (typeof input?.tool_name === 'string' && READ_TOOLS.has(input.tool_name)) return path ? [{ type: 'read', path }] : [];

  if (input?.tool_name === 'apply_patch' && typeof toolInput.command === 'string') {
    // One write per file in the patch, so path rules apply to each of them.
    const patch = toolInput.command;
    const paths = patchPaths(patch).map((file) => projectPath(file, cwd));
    return (paths.length ? paths : [path]).map((file) => ({ type: 'write', path: file, content: patch }));
  }
  if (typeof toolInput.command === 'string') return [{ type: 'command', command: toolInput.command }];
  if (Array.isArray(toolInput.command)) return [{ type: 'command', command: toolInput.command.map(String).map(shellQuote).join(' ') }];
  if (typeof toolInput.content === 'string') return [{ type: 'write', path, content: toolInput.content }];
  if (typeof toolInput.new_string === 'string') return [{ type: 'write', path, content: toolInput.new_string }];
  if (input?.tool_name === 'NotebookEdit') {
    return [{ type: 'write', path, content: typeof toolInput.new_source === 'string' ? toolInput.new_source : '' }];
  }
  if (Array.isArray(toolInput.edits)) {
    const content = toolInput.edits.map((edit) => asRecord(edit).new_string).filter((text): text is string => typeof text === 'string');
    return [{ type: 'write', path, content: content.join('\n') }];
  }
  const patch = toolInput.input ?? toolInput.patch;
  if (typeof patch === 'string') return [{ type: 'write', path, content: patch }];
  return [];
}

function reasonOf(decision: PolicyDecision): string {
  return decision.matches
    .filter((match) => match.effect === decision.effect)
    .map((match) => `${match.ruleId}: ${match.description}`)
    .join(' | ');
}

/**
 * Claude Code: JSON `permissionDecision` (ask or deny). Codex: exit code 2 with the reason on
 * stderr; Codex has no "ask" hook decision, so ask is emulated as a block with an explanation.
 */
export function hookResponse(host: HookHost, decision: PolicyDecision): HookResponse {
  if (decision.effect === 'allow') return { exitCode: 0, stdout: '', stderr: '' };
  const reason = reasonOf(decision);
  if (host === 'claude-code') {
    const output = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision.effect, permissionDecisionReason: reason } };
    return { exitCode: 0, stdout: JSON.stringify(output), stderr: '' };
  }
  const prefix =
    decision.effect === 'ask'
      ? 'Blocked by Syntra policy: this action requires explicit human approval. Ask the user to run it or to approve it.'
      : 'Blocked by Syntra policy.';
  return { exitCode: 2, stdout: '', stderr: `${prefix} ${reason}` };
}

/**
 * Built-in guard for the integrity key (ADR-016), independent of glob patterns: a file action whose
 * resolved path is the key directory, inside it, or a parent of it is denied. Case-insensitive where
 * the file system is.
 */
export function keyDirectoryDecision(action: PolicyAction, cwd: string): PolicyDecision | null {
  if (action.type !== 'read' && action.type !== 'write') return null;
  if (!action.path || !touchesKeyDirectory(resolve(cwd, action.path))) return null;
  const match = {
    policyId: 'policy.safety',
    ruleId: 'safety.integrity-key-access',
    layer: 'mandatory' as const,
    effect: 'deny' as const,
    description: 'The local integrity key is used by the toolkit only (built-in path check).',
  };
  return { effect: 'deny', matches: [match], ignoredAllows: [] };
}

export function strictestDecision(engine: PolicyEngine, actions: PolicyAction[], cwd: string = process.cwd()): PolicyDecision {
  const rank = { allow: 0, ask: 1, deny: 2 } as const;
  return actions
    .map((action) => keyDirectoryDecision(action, cwd) ?? engine.evaluate(action, { cwd }))
    .reduce<PolicyDecision>((worst, current) => (rank[current.effect] > rank[worst.effect] ? current : worst), {
      effect: 'allow',
      matches: [],
      ignoredAllows: [],
    });
}

/**
 * The hook could not check the action (unreadable payload, missing or broken policies.json, an
 * engine error). The action is blocked, never let through: an unchecked action is not an allowed one.
 */
export function hookErrorResponse(host: HookHost, message: string): HookResponse {
  const decision: PolicyDecision = {
    effect: 'deny',
    matches: [
      {
        policyId: 'policy.safety',
        ruleId: 'syntra.policy-hook-error',
        layer: 'mandatory',
        effect: 'deny',
        description: `Syntra policy hook error: ${message}. The action was not checked, so it is blocked. Run npx create-syntra doctor in the project to find the broken file and npx create-syntra setup to restore it`,
      },
    ],
    ignoredAllows: [],
  };
  return hookResponse(host, decision);
}

const LAYERS = new Set(['mandatory', 'organization', 'project', 'user']);

/**
 * Why the loaded policies cannot be used, or null. An empty or truncated file would otherwise read as
 * "no rule matches" and let everything through.
 */
export function policiesProblem(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return 'policies.json holds no policies';
  const malformed = value.some((policy) => {
    const record = asRecord(policy);
    return !isString(record.id) || !LAYERS.has(record.layer as string) || !Array.isArray(record.rules);
  });
  if (malformed) return 'policies.json holds a policy without id, layer or rules';
  if (!value.some((policy) => asRecord(policy).layer === 'mandatory')) return 'policies.json has no mandatory policy';
  return null;
}

/** Runs the hook on one stdin payload with the policies file next to it. */
export function runHook(host: HookHost, stdin: string, policiesPath: string = join(__dirname, 'policies.json')): HookResponse {
  let input: unknown;
  try {
    input = JSON.parse(stdin);
  } catch {
    // A fixed message: the parser quotes the payload, which can hold the content being written.
    return hookErrorResponse(host, 'the hook payload is not valid JSON');
  }
  try {
    const problem = payloadProblem(input);
    if (problem) return hookErrorResponse(host, problem);
    const policies: unknown = JSON.parse(readFileSync(policiesPath, 'utf8'));
    const broken = policiesProblem(policies);
    if (broken) return hookErrorResponse(host, broken);
    const hookInput = input as Exclude<HookInput, null>;
    const cwd = typeof hookInput.cwd === 'string' ? hookInput.cwd : process.cwd();
    const engine = new PolicyEngine(policies as PolicyDocument[]);
    return hookResponse(host, strictestDecision(engine, actionsFromHookInput(hookInput, cwd), cwd));
  } catch (error) {
    return hookErrorResponse(host, (error as Error).message);
  }
}

function main(): void {
  const host: HookHost = process.argv.includes('codex') ? 'codex' : 'claude-code';
  let response: HookResponse;
  try {
    response = runHook(host, readFileSync(0, 'utf8'));
  } catch (error) {
    response = hookErrorResponse(host, (error as Error).message);
  }
  if (response.stdout) process.stdout.write(response.stdout);
  if (response.stderr) process.stderr.write(response.stderr);
  process.exitCode = response.exitCode;
}

if (require.main === module) main();
