import { describe, expect, it } from 'vitest';
import { claudeCodeAdapter } from '../../../src/adapters/claude-code';
import { codexAdapter } from '../../../src/adapters/codex';
import { writeTree } from '../../helpers/fs-tree';

describe('Claude Code adapter — existing config detection', () => {
  it('should find the Claude Code files a project already has', () => {
    const detection = claudeCodeAdapter.detectExistingConfig(
      writeTree({ '.claude/CLAUDE.md': '# Team\n', '.claude/settings.json': '{}', '.claude/agents/a.md': '', '.claude/rules/r.md': '' }),
    );

    expect(detection.present).toBe(true);
    expect(detection.artifacts).toEqual(
      expect.arrayContaining(['.claude/CLAUDE.md', '.claude/settings.json', '.claude/agents', '.claude/rules']),
    );
  });

  it('should report a root CLAUDE.md and .mcp.json', () => {
    const detection = claudeCodeAdapter.detectExistingConfig(
      writeTree({ 'CLAUDE.md': '# My project\n', '.claude/settings.json': '{}', '.mcp.json': '{}' }),
    );

    expect(detection).toEqual({
      adapter: 'claude-code',
      present: true,
      artifacts: ['.claude/settings.json', '.mcp.json', 'CLAUDE.md'],
    });
  });

  it('should report nothing for a repository without Claude Code config', () => {
    expect(claudeCodeAdapter.detectExistingConfig(writeTree({ 'README.md': '#' }))).toEqual({
      adapter: 'claude-code',
      present: false,
      artifacts: [],
    });
  });
});

describe('Codex adapter — existing config detection', () => {
  it('should find AGENTS.md and shared Agent Skills', () => {
    const detection = codexAdapter.detectExistingConfig(writeTree({ 'AGENTS.md': '# Team\n', '.agents/skills/s/SKILL.md': '' }));

    expect(detection.present).toBe(true);
    expect(detection.artifacts).toEqual(expect.arrayContaining(['.agents/skills', 'AGENTS.md']));
  });

  it('should find project Codex config files', () => {
    const detection = codexAdapter.detectExistingConfig(
      writeTree({ '.codex/config.toml': '', '.codex/hooks.json': '{}', 'AGENTS.override.md': '' }),
    );

    expect(detection.artifacts).toEqual(['.codex/config.toml', '.codex/hooks.json', 'AGENTS.override.md']);
  });
});
