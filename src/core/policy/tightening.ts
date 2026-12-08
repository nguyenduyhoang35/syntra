import type { PolicyDocument, PolicyLayer, PolicyRule } from '../../registry';

/**
 * Restrictions a project (`.syntra/policy.json`) or a pack (`policy` in pack.yaml) adds to the
 * command policy. Every list only adds `ask` rules; the engine takes the strictest matching effect,
 * so nothing written here can allow an action, lower an effect or remove a built-in rule.
 */
export interface PolicyTightening {
  /** Branch names or globs (`release/*`) guarded like `main`: pushing to, deleting, moving or resetting them asks. */
  protectedBranches: string[];
  /** Host names or globs (`*.prod.example`); any command that names one asks. */
  productionHosts: string[];
  /** Token globs of commands that write to a database (`npm run db:migrate *`). */
  databaseWriteCommands: string[];
  /** Database client programs (`psql`); writing statements, or statements the policy cannot read, ask. */
  databaseClients: string[];
  /** Project-relative globs of secret files (`.env*`); reading or naming them in a command asks. */
  secretFiles: string[];
}

export const TIGHTENING_KEYS = ['protectedBranches', 'productionHosts', 'databaseWriteCommands', 'databaseClients', 'secretFiles'] as const;
type TighteningKey = (typeof TIGHTENING_KEYS)[number];

export interface TighteningParse {
  tightening: PolicyTightening;
  problems: string[];
}

const MAX_ENTRIES = 100;
const MAX_LENGTH = 200;
/** Keys that read as a way to allow, exempt, lower or remove: refused by name, with the reason. */
const LOOSENING_KEY = /^(allow|permit|effect|decision|downgrade|rules?$|disable|remove|exclude|except|override|mandatory|layer|polic|unprotect|skip|ignore|trust|bypass|safe|exempt)/i;

const ENTRY_SHAPES: Record<TighteningKey, { shape: RegExp; hint: string }> = {
  protectedBranches: { shape: /^(?!-)[A-Za-z0-9._/*+-]+$/, hint: 'a branch name or glob such as release/*' },
  productionHosts: { shape: /^[A-Za-z0-9.*_-]+$/, hint: 'a host name or glob such as *.prod.example' },
  databaseWriteCommands: { shape: /^(?!\*(\s|$))[^\s"'`\\][^"'`\\]*$/, hint: 'a command token glob that starts with a program, such as npm run db:migrate *' },
  databaseClients: { shape: /^[A-Za-z0-9][A-Za-z0-9._+-]*$/, hint: 'a program name such as psql' },
  secretFiles: { shape: /^(?![/!])(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9._/*?{},@+-]+$/, hint: 'a project-relative glob such as .env* or config/*.key' },
};

const emptyTightening = (): PolicyTightening => ({ protectedBranches: [], productionHosts: [], databaseWriteCommands: [], databaseClients: [], secretFiles: [] });

function entryProblem(where: string, key: TighteningKey, entry: unknown): string | null {
  if (typeof entry !== 'string') return `${where}.${key}: every entry must be a string (a pattern that adds a restriction)`;
  if (entry.startsWith('!')) return `${where}.${key}: "${entry}" is a negated pattern, which would exempt matches; only patterns that add restrictions are allowed`;
  if (entry.length > MAX_LENGTH) return `${where}.${key}: an entry is longer than ${MAX_LENGTH} characters`;
  if (!/[A-Za-z0-9]/.test(entry) || !ENTRY_SHAPES[key].shape.test(entry.trim())) return `${where}.${key}: "${entry}" is not ${ENTRY_SHAPES[key].hint}`;
  return null;
}

function listProblems(where: string, key: TighteningKey, value: unknown): string[] {
  if (!Array.isArray(value)) return [`${where}.${key} must be a list of strings`];
  if (value.length > MAX_ENTRIES) return [`${where}.${key} holds more than ${MAX_ENTRIES} entries`];
  return value.map((entry) => entryProblem(where, key, entry)).filter((problem): problem is string => problem !== null);
}

function keyProblem(where: string, key: string): string {
  const allowed = TIGHTENING_KEYS.join(', ');
  if (LOOSENING_KEY.test(key)) return `${where}: "${key}" would loosen the command policy; this section can only add restrictions (${allowed})`;
  return `${where}: unknown key "${key}"; use ${allowed}`;
}

/**
 * Reads a tightening section. Anything that is not one of the known lists of plain patterns is an
 * error, never ignored: an unknown key may be someone's attempt to allow or exempt.
 */
export function parseTightening(value: unknown, where: string): TighteningParse {
  const tightening = emptyTightening();
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { tightening, problems: [`${where} must be an object`] };
  const problems: string[] = [];
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    if (!(TIGHTENING_KEYS as readonly string[]).includes(key)) {
      problems.push(keyProblem(where, key));
      continue;
    }
    const found = listProblems(where, key as TighteningKey, list);
    problems.push(...found);
    if (found.length === 0) tightening[key as TighteningKey] = [...new Set((list as string[]).map((entry) => entry.trim()))];
  }
  return { tightening, problems };
}

/** Problems of the `policy` section of a manifest (pack.yaml); none when it has no such section. */
export function manifestPolicyProblems(manifest: unknown): string[] {
  const section = (manifest as { policy?: unknown } | null)?.policy;
  return section === undefined ? [] : parseTightening(section, 'pack.yaml policy').problems;
}

/** What a manifest's `policy` section adds, in one line for the person deciding whether to install it. */
export function manifestPolicySummary(manifest: unknown): string | null {
  const section = (manifest as { policy?: unknown } | null)?.policy;
  if (section === undefined) return null;
  const { tightening, problems } = parseTightening(section, 'pack.yaml policy');
  const parts = TIGHTENING_KEYS.filter((key) => tightening[key].length).map((key) => `${key}: ${tightening[key].join(', ')}`);
  return problems.length || !parts.length ? null : `adds command restrictions (ask only): ${parts.join('; ')}`;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** A token whose value is only known when the command runs (see shell-text UNKNOWN). */
const UNKNOWN_TOKEN = '[^ ]*\\u0000[^ ]*';

/** A glob as a regular expression over one token of a joined command (`*` within the token). */
function tokenRegex(glob: string): string {
  return `(?:${glob.split('*').map(escapeRegex).join('[^ ]*')}|${UNKNOWN_TOKEN})`;
}

const BRANCH_CHANGE_FLAGS = '(?:-D|-d|--delete|-f|--force|-m|-M|--move|-c|-C|--copy)';

function branchRefRegexes(branch: string): string[] {
  const name = tokenRegex(branch);
  const end = '(?: |$)';
  return [
    `^git branch(?=.* ${BRANCH_CHANGE_FLAGS}${end})(?=.* ${name}${end})`,
    `^git checkout(?: .*)? -B ${name}${end}`,
    `^git switch(?: .*)? (?:-C|--force-create) ${name}${end}`,
    `^git switch(?: .*)? --force-create=${name}${end}`,
    `^git update-ref(?: .*)? refs/heads/${name}${end}`,
  ];
}

function branchRules(branches: readonly string[], ids: RuleIds): PolicyRule[] {
  if (branches.length === 0) return [];
  return [
    {
      id: ids.rule('protected-branch-push'),
      description: `Pushing to a protected branch (${branches.join(', ')}), or pushing every branch at once, needs explicit approval${ids.source}.`,
      effect: 'ask',
      match: { commands: [...branches.map((branch) => `git push * ${branch} *`), 'git push * --mirror *', 'git push * --all *', 'git push * --branches *'] },
    },
    {
      id: ids.rule('protected-branch-ref'),
      description: `Deleting, moving or resetting a protected branch (${branches.join(', ')}) needs explicit approval${ids.source}.`,
      effect: 'ask',
      match: { commandRegex: branches.flatMap(branchRefRegexes) },
    },
  ];
}

function hostRules(hosts: readonly string[], ids: RuleIds): PolicyRule[] {
  if (hosts.length === 0) return [];
  const host = (glob: string) => glob.split('*').map(escapeRegex).join('[A-Za-z0-9.-]*');
  return [
    {
      id: ids.rule('production-host'),
      description: `A command that names a production host (${hosts.join(', ')}) needs explicit approval${ids.source}.`,
      effect: 'ask',
      match: { ignoreCase: true, commandRegex: hosts.map((glob) => `(?:^|[^A-Za-z0-9.-])${host(glob)}(?![A-Za-z0-9.-])`) },
    },
  ];
}

const WRITE_STATEMENT =
  '\\b(?:insert|update|delete|merge|upsert|drop|create|alter|truncate|grant|revoke|rename|call|exec|execute|begin|copy|lock|comment\\s+on|replace\\s+into)\\b';

function databaseRules(tightening: PolicyTightening, ids: RuleIds): PolicyRule[] {
  const rules: PolicyRule[] = [];
  if (tightening.databaseWriteCommands.length > 0) {
    rules.push({
      id: ids.rule('database-write-command'),
      description: `A command that writes to a database needs explicit approval${ids.source}.`,
      effect: 'ask',
      match: { commands: tightening.databaseWriteCommands },
    });
  }
  const clients = tightening.databaseClients;
  if (clients.length === 0) return rules;
  const names = `(?:${clients.map(escapeRegex).join('|')})`;
  const start = `(?:^|[\\s;&|(/'"\`])${names}(?=$|[\\s;&|)'"\`])`;
  rules.push(
    {
      id: ids.rule('database-client-write'),
      description: `A database client (${clients.join(', ')}) given a statement that writes or runs code needs explicit approval${ids.source}.`,
      effect: 'ask',
      match: { ignoreCase: true, commandRegex: [`^(?=[\\s\\S]*${start})(?=[\\s\\S]*${WRITE_STATEMENT})`] },
    },
    {
      id: ids.rule('database-client-unseen'),
      description: `A database client (${clients.join(', ')}) reading statements from a file or a pipe needs explicit approval: the policy cannot see them${ids.source}.`,
      effect: 'ask',
      match: {
        commandRegex: [
          `${start}[^\\n;&|]*?(?:\\s(?:-f|--file|-i|--input)(?:[\\s=]|$)|\\s@|(?<!<)<(?!<))`,
          `\\|\\s*(?:\\S*/)?${names}(?=$|[\\s;&|)])`,
        ],
      },
    },
  );
  return rules;
}

/** A path glob as a regular expression over a word of a command (`**` crosses directories). */
function pathRegex(glob: string): string {
  const body = glob
    .replace(/^\*\*\//, '')
    .split(/(\*\*\/|\*\*|\*|\?|\{[^}]*\})/)
    .map((part) => {
      if (part === '**/') return `(?:[^\\s'"]*/)?`;
      if (part === '**') return `[^\\s'"]*`;
      if (part === '*') return `[^\\s/'"]*`;
      if (part === '?') return `[^\\s/'"]`;
      if (/^\{.*\}$/.test(part)) return `(?:${part.slice(1, -1).split(',').map(escapeRegex).join('|')})`;
      return escapeRegex(part);
    })
    .join('');
  return `(?:^|[\\s'"=<>:(/@])${body}(?=$|[\\s'";&|)<>])`;
}

function secretRules(globs: readonly string[], ids: RuleIds): PolicyRule[] {
  if (globs.length === 0) return [];
  const files = [...new Set(globs.flatMap((glob) => (glob.includes('/') ? [glob] : [glob, `**/${glob}`])))];
  return [
    {
      id: ids.rule('secret-file'),
      description: `Reading or writing a secret file (${globs.join(', ')}), or naming one in a command, needs explicit approval${ids.source}.`,
      effect: 'ask',
      match: { readPaths: files, paths: files, commandRegex: globs.map(pathRegex) },
    },
  ];
}

interface RuleIds {
  rule(name: string): string;
  /** ` (from …)`, appended to every description. */
  source: string;
}

export interface TighteningSource {
  /** Policy id, e.g. `policy.project-file`. */
  id: string;
  layer: PolicyLayer;
  /** Prefix of every rule id, e.g. `project-file`. */
  rulePrefix: string;
  /** Where the restrictions come from, for the explanation trail. */
  label: string;
}

/** The policy document for a tightening section, or null when it adds nothing. */
export function tighteningPolicy(tightening: PolicyTightening, source: TighteningSource): PolicyDocument | null {
  const ids: RuleIds = { rule: (name) => `${source.rulePrefix}.${name}`, source: ` (from ${source.label})` };
  const rules = [
    ...branchRules(tightening.protectedBranches, ids),
    ...hostRules(tightening.productionHosts, ids),
    ...databaseRules(tightening, ids),
    ...secretRules(tightening.secretFiles, ids),
  ];
  if (rules.length === 0) return null;
  return { schema: 'policy/v1', id: source.id, layer: source.layer, description: `Restrictions added by ${source.label}; they can only ask for approval, never allow.`, rules };
}
