import { describe, expect, it } from 'vitest';
import { skillDescription } from '../../../src/adapters/common/generation-context';

describe('skillDescription', () => {
  it('should put what the skill does before trigger phrases that omit it', () => {
    expect(skillDescription({ description: 'Runs every check on the diff and reports one status', triggers: 'Done yet? Ready to commit?' }))
      .toBe('Runs every check on the diff and reports one status. Done yet? Ready to commit?');
  });

  it('should keep triggers that already carry the description', () => {
    const description = 'Use when a PHP project fails with Composer.';
    expect(skillDescription({ description, triggers: description })).toBe(description);
    expect(skillDescription({ description, triggers: `${description} - Fix composer.` })).toBe(`${description} - Fix composer.`);
  });

  it('should keep a description that already carries the triggers', () => {
    expect(skillDescription({ description: 'Audits security. Use for a security review.', triggers: 'Use for a security review.' }))
      .toBe('Audits security. Use for a security review.');
  });
});
