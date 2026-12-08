import { describe, expect, it } from 'vitest';
import {
  canonicalPayload,
  judgeApprovals,
  parseAllowedSigners,
  parseApproval,
  serializeApproval,
  type ApprovalContext,
  type ApprovalPayload,
  type SignedApproval,
} from '../../../src/core/maintainability';
import { signerGrowth } from '../../../src/core/maintainability/approval';
import { repositoryFromUrl, repositoryIdentity } from '../../../src/shared/git-revision';
import { signWithSshKey, verifySshSignature } from '../../../src/shared/ssh-signature';
import { testKey } from '../../helpers/ssh-keys';

const COMMIT_A = 'a'.repeat(40);
const COMMIT_B = 'b'.repeat(40);
const DIGEST = `sha256:${'1'.repeat(64)}`;
const PAYLOAD: ApprovalPayload = { version: 1, kind: 'change', repository: 'github.com/acme/app', base: COMMIT_A, candidate: COMMIT_B, growth: DIGEST, items: 2, by: 'owner', at: '2026-12-08T00:00:00.000Z', reason: 'reviewed both changes in the pull request' };
const SIGNERS = 'owner ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIA1y8eN5jM5h4lB+H1k1s9g1qvZp3G9Q0n2X5b8nXc9T\n';

function context(changes: Partial<ApprovalContext> = {}): ApprovalContext {
  const approval: SignedApproval = { path: '.syntra/approvals/x.json', payload: PAYLOAD, signature: 'sig' };
  return { growth: ['a', 'b'], digest: DIGEST, repository: 'github.com/acme/app', base: COMMIT_A, candidate: COMMIT_B, baseSigners: SIGNERS, trustRoot: null, currentSigners: SIGNERS, approvals: [approval], ...changes };
}
const valid = { covers: () => true, verify: () => ({ state: 'valid' as const }) };

describe('approval payloads', () => {
  it('should sign the same bytes whatever the key order of the file', () => {
    const { reason, ...rest } = PAYLOAD;
    const reordered = JSON.parse(JSON.stringify({ reason, ...rest })) as ApprovalPayload;

    expect(canonicalPayload(reordered)).toBe(canonicalPayload(PAYLOAD));
    expect(canonicalPayload(PAYLOAD).endsWith('}\n')).toBe(true);
  });

  it('should read back what it writes', () => {
    const parsed = parseApproval('a.json', serializeApproval(PAYLOAD, 'sig'));

    expect(parsed).toEqual({ ok: true, approval: { path: 'a.json', payload: PAYLOAD, signature: 'sig' } });
  });

  it.each([
    ['short commit', { base: 'abc123' }, 'base must be a full commit id'],
    ['placeholder reason', { reason: 'ok' }, 'does not say why'],
    ['template reason left in', { reason: '<bạn tự viết>' }, 'does not say why'],
    ['template reason in English', { reason: '<what you reviewed and why you accept it>' }, 'does not say why'],
    ['unknown kind', { kind: 'any' }, 'kind must be bootstrap or change'],
    ['principal with spaces', { by: 'the owner' }, 'by must be a signer principal'],
  ])('should refuse a payload with a %s', (_, change, message) => {
    const parsed = parseApproval('a.json', JSON.stringify({ payload: { ...PAYLOAD, ...change }, signature: 'sig' }));

    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? '' : parsed.error).toContain(message);
  });
});

describe('allowed signers', () => {
  it('should read principals, options and keys, skipping comments', () => {
    const [entry] = parseAllowedSigners(`# the owner\nowner,release namespaces="syntra-maintainability-approval" ${SIGNERS.split(' ').slice(1).join(' ')}`);

    expect(entry?.principals).toEqual(['owner', 'release']);
    expect(entry?.fingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
  });

  it('should report a signer the current revision adds, not one it keeps or removes', () => {
    const owner = parseAllowedSigners(SIGNERS);
    const both = parseAllowedSigners(`${SIGNERS}agent ${SIGNERS.split(' ').slice(1).join(' ')}`);

    expect(signerGrowth(owner, both)).toEqual([`signer added agent ${owner[0]!.fingerprint}`]);
    expect(signerGrowth(both, owner)).toEqual([]);
  });
});

describe('judging approvals', () => {
  it('should approve a matching, covering approval with a valid signature', () => {
    expect(judgeApprovals(context(), valid)).toMatchObject({ approved: true });
  });

  it('should approve no growth without any approval', () => {
    expect(judgeApprovals(context({ growth: [], approvals: [] }), valid)).toEqual({ approved: true, approval: null });
  });

  it('should treat a bootstrap approval in a change, or the reverse, as not covering', () => {
    expect(judgeApprovals(context({ baseSigners: null, trustRoot: SIGNERS }), valid)).toMatchObject({ approved: false, reason: expect.stringContaining('a change approval, but this is a bootstrap') as unknown });
  });

  it('should not verify against the trust root once the base has signers', () => {
    const calls: string[] = [];
    judgeApprovals(context({ trustRoot: 'other ssh-ed25519 AAAA\n' }), { covers: () => true, verify: ({ allowedSigners }) => (calls.push(allowedSigners), { state: 'valid' }) });

    expect(calls).toEqual([SIGNERS]);
  });

  it('should leave the result unverifiable, never approved, when signatures cannot be checked or the repository is unknown', () => {
    expect(judgeApprovals(context(), { covers: () => true, verify: () => ({ state: 'unavailable', reason: 'no ssh-keygen' }) })).toEqual({ approved: false, unverifiable: true, reason: 'no ssh-keygen' });
    expect(judgeApprovals(context({ repository: null }), valid)).toMatchObject({ approved: false, unverifiable: true });
  });

  it('should refuse when the working tree has changes no commit holds', () => {
    expect(judgeApprovals(context({ candidate: null }), valid)).toMatchObject({ approved: false, reason: expect.stringContaining('other changes since') as unknown });
  });
});

describe('ssh signatures', () => {
  it('should verify a signature over the exact text, for the listed principal only', () => {
    const key = testKey('owner');
    const signed = signWithSshKey({ keyPath: key.privateKey, namespace: 'test-ns', text: 'hello\n' });
    if (!signed.ok) throw new Error(signed.reason);
    const check = (principal: string, text: string, namespace = 'test-ns') => verifySshSignature({ allowedSigners: `${principal} ${key.publicKey}\n`, principal, namespace, text, signature: signed.signature }).state;

    expect(check('owner', 'hello\n')).toBe('valid');
    expect(check('owner', 'hello!\n')).toBe('invalid');
    expect(check('owner', 'hello\n', 'other-ns')).toBe('invalid');
    expect(verifySshSignature({ allowedSigners: `someone ${key.publicKey}\n`, principal: 'owner', namespace: 'test-ns', text: 'hello\n', signature: signed.signature }).state).toBe('invalid');
  });

  it('should report a missing ssh-keygen as unavailable, never valid', () => {
    const path = process.env.PATH;
    process.env.PATH = '/nonexistent';
    try {
      expect(verifySshSignature({ allowedSigners: SIGNERS, principal: 'owner', namespace: 'x', text: 'x', signature: 'x' }).state).toBe('unavailable');
    } finally {
      process.env.PATH = path;
    }
  });
});

describe('repository identity', () => {
  it.each([
    ['https://github.com/acme/app.git', 'github.com/acme/app'],
    ['git@github.com:acme/app.git', 'github.com/acme/app'],
    ['ssh://git@GitHub.com/acme/app', 'github.com/acme/app'],
    ['not a url', null],
  ])('should read %s as %s', (url, identity) => {
    expect(repositoryFromUrl(url)).toBe(identity);
  });

  it('should prefer GitHub Actions variables', () => {
    expect(repositoryIdentity('/nonexistent', { GITHUB_REPOSITORY: 'acme/app', GITHUB_SERVER_URL: 'https://github.com' })).toBe('github.com/acme/app');
  });
});
