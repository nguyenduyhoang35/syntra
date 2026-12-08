import type { PolicyDocument, PolicyEffect, PolicyLayer, PolicyRule } from '../../registry';
import { matchesGlob } from '../../shared/glob';
import { analyzeCommand, matchesTokenGlob, type AnalysisContext, type CommandAnalysis } from './command-matcher';

export type PolicyAction =
  | { type: 'command'; command: string }
  | { type: 'write'; path: string; content: string }
  | { type: 'read'; path: string }
  | { type: 'intent'; intent: string };

export interface PolicyRuleMatch {
  policyId: string;
  ruleId: string;
  layer: PolicyLayer;
  effect: PolicyEffect;
  description: string;
}

export interface IgnoredAllow extends PolicyRuleMatch {
  /** The rule whose stricter effect won. */
  overriddenBy: string;
}

export interface PolicyDecision {
  effect: PolicyEffect;
  /** Every matching rule, ordered by layer rank then rule order: the explanation trail. */
  matches: PolicyRuleMatch[];
  /** Allow rules that matched but could not loosen a stricter rule (narrow-only, docs/v2/05 §7.4). */
  ignoredAllows: IgnoredAllow[];
}

/** Where an action runs; a command's scripts, package.json and git config are only read when `cwd` is given. */
export type PolicyContext = AnalysisContext;

const LAYER_RANK: Record<PolicyLayer, number> = { mandatory: 0, organization: 1, project: 2, user: 3 };
const RESTRICTION: Record<PolicyEffect, number> = { allow: 0, ask: 1, deny: 2 };

function compile(patterns: string[] | undefined, ignoreCase: boolean | undefined): RegExp[] {
  return (patterns ?? []).map((pattern) => new RegExp(pattern, ignoreCase ? 'i' : ''));
}

function intentMatches(ruleIntent: string, actionIntent: string): boolean {
  return actionIntent === ruleIntent || actionIntent.startsWith(`${ruleIntent}:`);
}

/** Project-relative, forward slashes, no leading `./`. */
function normalisePath(path: string): string {
  return path.split('\\').join('/').replace(/^(\.\/)+/, '');
}

/** Every write criterion the rule has must match; a rule without one does not match writes. */
function writeMatches(rule: PolicyRule, contentRegex: RegExp[], action: { path: string; content: string }): boolean {
  const { paths } = rule.match;
  if (!paths && contentRegex.length === 0) return false;
  const pathOk = !paths || paths.some((glob) => matchesGlob(normalisePath(action.path), glob));
  const contentOk = contentRegex.length === 0 || contentRegex.some((regex) => regex.test(action.content));
  return pathOk && contentOk;
}

/** Built-in mandatory match for a command line that could not be followed completely. */
function uncheckedMatch(reasons: readonly string[]): PolicyRuleMatch {
  return {
    policyId: 'policy.safety',
    ruleId: 'syntra.command-unchecked',
    layer: 'mandatory',
    effect: 'ask',
    description: `The command could not be checked completely (${reasons.join('; ')}). Approve it only if you know what it runs.`,
  };
}

function commandMatches(rule: PolicyRule, commandRegex: RegExp[], command: string, analysis: CommandAnalysis): boolean {
  const ignoreCase = rule.match.ignoreCase ?? false;
  const byGlob = (rule.match.commands ?? []).some((pattern) =>
    analysis.segments.some((tokens) => matchesTokenGlob(pattern, tokens, ignoreCase)),
  );
  if (byGlob || commandRegex.length === 0) return byGlob;
  const texts = [command, ...analysis.texts, ...analysis.segments.map((tokens) => tokens.join(' '))];
  return commandRegex.some((regex) => texts.some((text) => regex.test(text)));
}

interface CompiledRule {
  policy: PolicyDocument;
  rule: PolicyRule;
  commandRegex: RegExp[];
  contentRegex: RegExp[];
}

/**
 * Evaluates actions against layered policy (docs/v2/05 §9). The effective effect is the most
 * restrictive matching effect across all layers, so lower layers can narrow but never loosen.
 */
export class PolicyEngine {
  private readonly rules: CompiledRule[];

  constructor(policies: readonly PolicyDocument[]) {
    this.rules = [...policies]
      .sort((a, b) => LAYER_RANK[a.layer] - LAYER_RANK[b.layer])
      .flatMap((policy) =>
        policy.rules.map((rule) => ({
          policy,
          rule,
          commandRegex: compile(rule.match.commandRegex, rule.match.ignoreCase),
          contentRegex: compile(rule.match.contentRegex, rule.match.ignoreCase),
        })),
      );
  }

  /**
   * A command is analysed once (see `analyzeCommand`); when part of it cannot be followed a built-in
   * mandatory `ask` match (`syntra.command-unchecked`) is added, so unknown input is never allowed silently.
   */
  evaluate(action: PolicyAction, context: PolicyContext = {}): PolicyDecision {
    const analysis = action.type === 'command' ? analyzeCommand(action.command, context) : undefined;
    const matches: PolicyRuleMatch[] = this.rules
      .filter((compiled) => this.ruleMatches(compiled, action, analysis))
      .map(({ policy, rule }) => ({
        policyId: policy.id,
        ruleId: rule.id,
        layer: policy.layer,
        effect: rule.effect,
        description: rule.description,
      }));
    if (analysis && analysis.unchecked.length > 0) matches.push(uncheckedMatch(analysis.unchecked));

    const winner = matches.reduce<PolicyRuleMatch | undefined>(
      (strictest, match) => (!strictest || RESTRICTION[match.effect] > RESTRICTION[strictest.effect] ? match : strictest),
      undefined,
    );
    const effect = winner?.effect ?? 'allow';
    const ignoredAllows =
      effect === 'allow' || !winner
        ? []
        : matches.filter((match) => match.effect === 'allow').map((match) => ({ ...match, overriddenBy: winner.ruleId }));

    return { effect, matches, ignoredAllows };
  }

  private ruleMatches({ rule, commandRegex, contentRegex }: CompiledRule, action: PolicyAction, analysis?: CommandAnalysis): boolean {
    switch (action.type) {
      case 'command':
        return commandMatches(rule, commandRegex, action.command, analysis!);
      case 'write':
        return writeMatches(rule, contentRegex, action);
      case 'read':
        return (rule.match.readPaths ?? []).some((glob) => matchesGlob(normalisePath(action.path), glob));
      case 'intent':
        return (rule.match.intents ?? []).some((intent) => intentMatches(intent, action.intent));
    }
  }
}
