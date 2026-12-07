/**
 * Release channels (docs/releases/RELEASE-ACCEPTANCE.md). One codebase, three channels, told apart
 * by the version's prerelease identifier and published under the npm dist-tag of the same name:
 *
 *   2.2.0-preview.1  → preview  Technical Preview: every command, experimental ones with a notice
 *   2.2.0-beta.1     → beta     Private Beta: experimental commands need --experimental
 *   2.2.0            → latest   Stable: same rule as beta
 *
 * Any other prerelease identifier (rc, alpha, a local build) is treated as preview, the channel that
 * promises least.
 */
export type Channel = 'preview' | 'beta' | 'latest';
export const CHANNELS: readonly Channel[] = ['preview', 'beta', 'latest'];

/** Supported: in the Private Beta scope, with acceptance tests. Experimental: works, may change, not in the beta scope. */
export type Stability = 'supported' | 'experimental';

export const EXPERIMENTAL_ENV = 'SYNTRA_EXPERIMENTAL';

/**
 * The Private Beta scope: installing, checking, updating and removing the configuration, the quality
 * gates, and read-only commands. Everything else is experimental until it has acceptance tests and
 * evidence from real projects.
 */
const SUPPORTED_COMMANDS: ReadonlySet<string> = new Set([
  'help',
  'version',
  'init',
  'setup',
  'diff',
  'update',
  'doctor',
  'diagnose',
  'rollback',
  'uninstall',
  'gates',
  'report',
  'hosts',
  'isolation',
  'catalog',
  'explore',
]);

export function stabilityOf(command: string): Stability {
  return SUPPORTED_COMMANDS.has(command) ? 'supported' : 'experimental';
}

export function supportedCommands(): string[] {
  return [...SUPPORTED_COMMANDS];
}

export function channelOf(version: string): Channel {
  const prerelease = /^\d+\.\d+\.\d+-([0-9A-Za-z-]+)/.exec(version)?.[1];
  if (prerelease === undefined) return 'latest';
  return prerelease === 'beta' ? 'beta' : 'preview';
}

export type CommandAccess = { allowed: true; notice: string | null } | { allowed: false; reason: string };

/**
 * Calls the agent makes back into the toolkit during a run that a person already started with opt-in
 * (`run deliver`): refusing them would break that run, and a notice per call is noise.
 */
const CALLBACKS: ReadonlySet<string> = new Set(['run event']);

/**
 * Whether `command` may run in this channel. Experimental commands run in preview with a notice; in
 * beta and stable they need an explicit opt-in, so a beta user does not land in one by accident.
 */
export function commandAccess(command: string, channel: Channel, optedIn: boolean, action?: string): CommandAccess {
  if (stabilityOf(command) === 'supported' || CALLBACKS.has(`${command} ${action ?? ''}`)) return { allowed: true, notice: null };
  const notice = `note: "${command}" is experimental: it may change or be removed, and it is not covered by the Private Beta acceptance tests.`;
  if (channel === 'preview' || optedIn) return { allowed: true, notice };
  return {
    allowed: false,
    reason: `"${command}" is experimental and is not part of the ${channel === 'beta' ? 'Private Beta' : 'stable'} scope. Re-run with --experimental (or ${EXPERIMENTAL_ENV}=1) to use it anyway.`,
  };
}
