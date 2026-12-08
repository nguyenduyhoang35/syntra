import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { parse } from 'yaml';
import { manifestPolicyProblems, manifestPolicySummary, parseTightening, tighteningPolicy, type PolicyTightening } from '../core/policy/tightening';
import { STATE_DIR } from '../installer/manifest';
import { readRegularFile, type PolicyDocument } from '../registry';
import { readProjectFile } from '../shared/project-fs';
import { PACKS_DIR, readPacksLock, type PackPreview } from './packs';

/** Restrictions a project adds to the command policy; only the toolkit and people write under .syntra. */
export const PROJECT_POLICY = `${STATE_DIR}/policy.json`;

function checked(value: unknown, where: string): PolicyTightening {
  const { tightening, problems } = parseTightening(value, where);
  if (problems.length) throw new Error(`${where} is refused: ${problems.join('; ')}`);
  return tightening;
}

function projectPolicy(root: string): PolicyDocument[] {
  const raw = readProjectFile(root, PROJECT_POLICY);
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw.toString('utf8'));
  } catch (error) {
    throw new Error(`${PROJECT_POLICY} is not valid JSON: ${(error as Error).message.split('\n')[0]}`);
  }
  const document = tighteningPolicy(checked(value, PROJECT_POLICY), { id: 'policy.project-file', layer: 'project', rulePrefix: 'project-file', label: PROJECT_POLICY });
  return document ? [document] : [];
}

/** Installed packs are read only after `projectCatalog` verified them against the lock. */
function packPolicies(root: string): PolicyDocument[] {
  return readPacksLock(root).packs.flatMap((pack) => {
    const manifest = parse(readRegularFile(join(root, PACKS_DIR, pack.id, 'pack.yaml')).toString('utf8')) as { policy?: unknown } | null;
    if (manifest?.policy === undefined) return [];
    const label = `pack ${pack.id}`;
    const document = tighteningPolicy(checked(manifest.policy, `${label} pack.yaml policy`), { id: `policy.pack.${pack.id}`, layer: 'organization', rulePrefix: `pack.${pack.id}`, label });
    return document ? [document] : [];
  });
}

/**
 * A pack preview with the manifest's `policy` section checked: a problem refuses the install, and the
 * restrictions it adds are shown as a note. Setup checks installed packs again.
 */
export function withPackPolicy(preview: PackPreview): PackPreview {
  const text = preview.files.find((file) => file.path === 'pack.yaml')?.content;
  if (text === undefined) return preview;
  const manifest: unknown = parse(text);
  const problems = manifestPolicyProblems(manifest);
  const summary = manifestPolicySummary(manifest);
  return { ...preview, problems: [...preview.problems, ...problems], notes: [...preview.notes, ...(summary ? [summary] : [])], files: problems.length ? [] : preview.files };
}

/**
 * The bundled policies with the restrictions installed packs and `.syntra/policy.json` add. The
 * result is a union: every bundled rule stays, and an added rule can only ask.
 */
export function effectivePolicies(root: string, bundled: readonly PolicyDocument[]): PolicyDocument[] {
  return [...bundled, ...packPolicies(root), ...projectPolicy(root)];
}

/** The catalog digest with the project policy file folded in, so editing it shows as drift. */
export function digestWithProjectPolicy(root: string, digest: string): string {
  const raw = readProjectFile(root, PROJECT_POLICY);
  if (raw === null) return digest;
  return `sha256:${createHash('sha256').update(`${digest}\n${PROJECT_POLICY} ${createHash('sha256').update(raw).digest('hex')}`).digest('hex')}`;
}
