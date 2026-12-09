import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Adapter, GenerationResult } from '../adapters/adapter';
import { claudeCodeAdapter } from '../adapters/claude-code';
import { codexAdapter } from '../adapters/codex';
import type { HostConfigDetection, ProjectProfile } from '../core/contracts';
import { detectProject, projectStacks } from '../core/project-detection';
import {
  applyPlan,
  planInstall,
  readManifest,
  resolveConflicts,
  type ApplyResult,
  type ConflictStrategy,
  type InstallPlan,
  type ManifestMeta,
} from '../installer';
import {
  KnowledgeIndex,
  Registry,
  type AdapterId,
  type Diagnostic,
  type ProfileEntry,
} from '../registry';
import { projectCatalog } from './packs';
import { digestWithProjectPolicy, effectivePolicies } from './policy-tightening';
import { loadPolicyHookAssets } from './policy-hook-assets';
import { readProjectSelection } from './selection';

const ADAPTERS: Record<AdapterId, Adapter> = { 'claude-code': claudeCodeAdapter, codex: codexAdapter };
const DEFAULT_ADAPTER: AdapterId = 'claude-code';
const DEFAULT_PROFILE = 'profile.standard';
const PACKAGE_ROOT = join(__dirname, '..', '..');

export interface SetupOptions {
  root: string;
  /** Default: the hosts already configured in the project, else Claude Code. */
  adapters?: AdapterId[];
  profileId?: string;
  /** Entries to include even though the profile excludes them (e.g. `rule.honesty` for `-H`). */
  includeIds?: string[];
  enabledTools?: string[];
  conflictStrategy?: ConflictStrategy;
  dryRun?: boolean;
  catalogDir?: string;
  distDir?: string;
  now?: () => Date;
}

export interface SetupOutcome {
  project: ProjectProfile;
  hosts: HostConfigDetection[];
  adapters: AdapterId[];
  generation: GenerationResult[];
  plan: InstallPlan;
  /** null on dry-run or when nothing needs to change. */
  applied: ApplyResult | null;
  /** True when the project already matches the generated configuration (idempotency). */
  upToDate: boolean;
  diagnostics: Diagnostic[];
}

function chooseAdapters(requested: AdapterId[] | undefined, hosts: HostConfigDetection[]): AdapterId[] {
  if (requested && requested.length > 0) return requested;
  const present = hosts.filter((host) => host.present).map((host) => host.adapter as AdapterId);
  return present.length > 0 ? present : [DEFAULT_ADAPTER];
}

/** Setup never deletes user config, so it points out the allow rules it keeps. */
function permissionWarnings(root: string): Diagnostic[] {
  let settings: { permissions?: { allow?: unknown[] } };
  try {
    settings = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8')) as typeof settings;
  } catch {
    return [];
  }
  const allow = settings.permissions?.allow ?? [];
  if (allow.length === 0) return [];
  return [
    {
      code: 'W_EXISTING_PERMISSIONS',
      severity: 'warning',
      message: `.claude/settings.json keeps ${allow.length} existing allow rule(s); review and remove the ones you do not need. The policy hook still checks every command.`,
    },
  ];
}

/**
 * Setup use case (W2.0-14 core, docs/v2/05 §11.1): validate the bundled catalog, detect the project
 * and existing host config, generate for each adapter, plan, resolve conflicts, then apply as one
 * transaction (or stop after planning on dry-run).
 */
export function runSetup(options: SetupOptions): SetupOutcome {
  const catalogDir = options.catalogDir ?? join(PACKAGE_ROOT, 'catalog');
  const { report, digest } = projectCatalog(options.root, catalogDir);
  if (!report.ok) throw new Error(`Catalog is invalid: ${report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => `${diagnostic.code}${diagnostic.entryId ? ` ${diagnostic.entryId}` : ''}`).join(', ')}`);

  const registry = new Registry(report.entries);
  const profileId = options.profileId ?? DEFAULT_PROFILE;
  const found = registry.get(profileId);
  if (found?.kind !== 'Profile') throw new Error(`Unknown profile "${profileId}"`);
  const includeIds = new Set(options.includeIds ?? []);
  const selection = readProjectSelection(options.root, registry);
  const profileExcludes = (found.excludes?.ids ?? []).filter((id) => !includeIds.has(id));
  const profile: ProfileEntry = { ...found, excludes: { ids: [...new Set([...profileExcludes, ...selection.excludeIds])] } };

  const project = detectProject(options.root);
  const hosts = Object.values(ADAPTERS).map((adapter) => adapter.detectExistingConfig(options.root));
  const adapters = chooseAdapters(options.adapters, hosts);
  const hookFiles = loadPolicyHookAssets(options.distDir).files;
  const toolkitVersion = (JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')) as { version: string }).version;

  const generation = adapters.map((id) =>
    ADAPTERS[id].generate({
      registry,
      knowledge: new KnowledgeIndex(report.loaded),
      profile,
      policies: effectivePolicies(options.root, report.policies),
      hookFiles,
      toolkitVersion,
      packEntries: new Set(report.loaded.filter((item) => item.pack).map((item) => item.entry.id)),
      enabledTools: options.enabledTools ?? [],
      projectStacks: projectStacks(project),
    }),
  );
  const diagnostics = [...selection.diagnostics, ...generation.flatMap((result) => result.diagnostics), ...permissionWarnings(options.root)];
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length > 0) throw new Error(`Generation failed: ${errors.map((diagnostic) => `${diagnostic.code} ${diagnostic.message}`).join('; ')}`);

  const meta: ManifestMeta = {
    toolkitVersion,
    catalogDigest: digestWithProjectPolicy(options.root, digest),
    adapters: Object.fromEntries(
      adapters.map((id) => [id, { version: ADAPTERS[id].version, hostCompat: 'unverified' as const, ...(id === 'codex' ? { trustRequired: true } : {}) }]),
    ),
    profile: profileId,
  };
  const plan = resolveConflicts(
    planInstall({ root: options.root, operations: generation.flatMap((result) => result.operations), meta, catalogIds: new Set(report.entries.map((entry) => entry.id)), excludedIds: new Set(selection.excludeIds) }),
    options.conflictStrategy ?? 'write-new',
  );
  const upToDate = plan.changes.every((change) => change.action === 'unchanged' || change.action === 'skip');
  const applied =
    options.dryRun || upToDate
      ? null
      : applyPlan(plan, { op: readManifest(options.root) ? 'update' : 'setup', ...(options.now ? { now: options.now } : {}) });

  return { project, hosts, adapters, generation, plan, applied, upToDate, diagnostics };
}
