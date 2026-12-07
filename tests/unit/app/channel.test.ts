import { describe, expect, it } from 'vitest';
import { channelOf, commandAccess, stabilityOf, supportedCommands } from '../../../src/app/channel';
import { channelGate } from '../../../src/app/release-check';
import { COMMANDS } from '../../../src/cli/args';

describe('release channels', () => {
  it('should read the channel from the prerelease identifier', () => {
    expect(channelOf('2.2.0-preview.1')).toBe('preview');
    expect(channelOf('2.2.0-beta.3')).toBe('beta');
    expect(channelOf('2.2.0')).toBe('latest');
    // Anything else promises least.
    expect(channelOf('2.2.0-rc.1')).toBe('preview');
    expect(channelOf('2.2.0-0')).toBe('preview');
  });

  it('should scope the Private Beta to install, check, update, remove, gates and read-only commands', () => {
    for (const command of supportedCommands()) expect([...COMMANDS, 'help', 'version']).toContain(command);
    expect(['init', 'setup', 'diff', 'update', 'doctor', 'diagnose', 'rollback', 'uninstall', 'gates'].map(stabilityOf)).toEqual(Array(9).fill('supported'));
    expect(['create', 'plan', 'run', 'spec', 'design', 'memory', 'pack', 'repo', 'context', 'foundation', 'team'].map(stabilityOf)).toEqual(Array(11).fill('experimental'));
  });

  it('should run an experimental command in preview with a notice', () => {
    expect(commandAccess('setup', 'preview', false)).toEqual({ allowed: true, notice: null });
    const access = commandAccess('spec', 'preview', false);
    expect(access.allowed).toBe(true);
    expect(access.allowed && access.notice).toContain('"spec" is experimental');
  });

  it("should let the agent's run events through in every channel, without a notice", () => {
    expect(commandAccess('run', 'beta', false, 'event')).toEqual({ allowed: true, notice: null });
    expect(commandAccess('run', 'beta', false, 'deliver').allowed).toBe(false);
  });

  it('should refuse an experimental command in beta and stable unless the person opts in', () => {
    for (const channel of ['beta', 'latest'] as const) {
      const refused = commandAccess('spec', channel, false);
      expect(refused.allowed).toBe(false);
      expect(!refused.allowed && refused.reason).toMatch(/--experimental .*SYNTRA_EXPERIMENTAL=1/);
      expect(commandAccess('spec', channel, true).allowed).toBe(true);
      expect(commandAccess('gates', channel, false)).toEqual({ allowed: true, notice: null });
    }
  });
});

describe('release channel gate', () => {
  it('should derive the dist-tag from the version', () => {
    expect(channelGate('2.2.0-preview.1', undefined)).toMatchObject({ status: 'PASS', evidence: expect.stringContaining('preview dist-tag') as unknown });
    expect(channelGate('2.2.0', 'latest').status).toBe('PASS');
    expect(channelGate('2.2.0-beta.2', 'beta').status).toBe('PASS');
  });

  it('should refuse a channel that disagrees with the version, and an unknown prerelease', () => {
    expect(channelGate('2.2.0-preview.1', 'beta')).toMatchObject({ status: 'FAIL', evidence: '2.2.0-preview.1 belongs to the preview channel, not beta' });
    expect(channelGate('2.2.0-preview.1', 'latest').status).toBe('FAIL');
    expect(channelGate('2.2.0', 'beta').status).toBe('FAIL');
    expect(channelGate('2.2.0-rc.1', undefined).status).toBe('FAIL');
    expect(channelGate('2.2.0-beta', undefined).status).toBe('FAIL');
    expect(channelGate('2.2.0-beta.1', 'nightly').status).toBe('FAIL');
  });
});
