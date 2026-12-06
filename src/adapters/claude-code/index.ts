import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { HostConfigDetection } from '../../core/contracts';
import type { Adapter } from '../adapter';
import { generateClaudeCode } from './generate';

/** Paths Claude Code reads (verified 2026-11-23, docs/v2/05 §10.2). */
const KNOWN_ARTIFACTS = [
  'CLAUDE.md',
  'CLAUDE.local.md',
  '.claude/CLAUDE.md',
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.claude/agents',
  '.claude/skills',
  '.claude/commands',
  '.claude/rules',
  '.claude/hooks',
  '.mcp.json',
];

export const claudeCodeAdapter: Adapter = {
  id: 'claude-code',
  version: '0.1.0',
  generate: generateClaudeCode,
  detectExistingConfig(root: string): HostConfigDetection {
    const artifacts = KNOWN_ARTIFACTS.filter((path) => existsSync(join(root, path))).sort();
    return { adapter: 'claude-code', present: artifacts.length > 0, artifacts };
  },
};

export { claudeCodeDelivery } from './delivery';
