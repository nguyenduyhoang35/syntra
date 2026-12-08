import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Diagnostic, Registry } from '../registry';

/** Where a project records the toolkit entries it leaves out, each with the reason. */
export const SELECTION_PATH = '.syntra/selection.json';

/** Kinds a project may leave out; profiles, policies and the rest shape safety and stay. */
const EXCLUDABLE_KINDS: ReadonlySet<string> = new Set(['Agent', 'Skill', 'Rule', 'Workflow']);

export interface ProjectSelection {
  excludeIds: string[];
  diagnostics: Diagnostic[];
}

function readSelectionFile(root: string): unknown {
  let text: string;
  try {
    text = readFileSync(join(root, SELECTION_PATH), 'utf8');
  } catch {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`${SELECTION_PATH} is not valid JSON: ${(error as Error).message}`);
  }
}

function exclusionsOf(value: unknown): Record<string, unknown> {
  const isObject = (item: unknown): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item);
  if (!isObject(value)) throw new Error(`${SELECTION_PATH} must be an object with an "exclude" map`);
  const unexpected = Object.keys(value).filter((key) => key !== 'exclude');
  if (unexpected.length > 0) throw new Error(`${SELECTION_PATH} has unexpected field(s): ${unexpected.join(', ')}`);
  if (!isObject(value.exclude)) throw new Error(`${SELECTION_PATH}: "exclude" must map entry ids to reasons`);
  return value.exclude;
}

function problemOf(registry: Registry, id: string, reason: unknown): string | null {
  const entry = registry.get(id);
  if (!entry) return `${id} is not a toolkit entry`;
  if (!EXCLUDABLE_KINDS.has(entry.kind)) return `${id} is a ${entry.kind}; only agents, skills, rules and workflows can be left out`;
  if (typeof reason !== 'string' || reason.trim().length === 0) return `${id} needs a reason`;
  return null;
}

/** Reads `.syntra/selection.json`; a missing file excludes nothing, an invalid one stops setup. */
export function readProjectSelection(root: string, registry: Registry): ProjectSelection {
  const value = readSelectionFile(root);
  if (value === null) return { excludeIds: [], diagnostics: [] };
  const exclude = exclusionsOf(value);
  const problems = Object.entries(exclude).flatMap(([id, reason]) => problemOf(registry, id, reason) ?? []);
  if (problems.length > 0) throw new Error(`${SELECTION_PATH}: ${problems.join('; ')}`);
  const excludeIds = Object.keys(exclude).sort();
  const diagnostics: Diagnostic[] = excludeIds.length === 0 ? [] : [{ code: 'W_PROJECT_EXCLUDES', severity: 'warning', message: `${SELECTION_PATH} leaves out ${excludeIds.length} entr${excludeIds.length === 1 ? 'y' : 'ies'}: ${excludeIds.join(', ')}`, file: SELECTION_PATH }];
  return { excludeIds, diagnostics };
}
