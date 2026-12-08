import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * SSH signatures (`ssh-keygen -Y sign` / `-Y verify`, OpenSSH 8.2 or later) over a text, as git uses them
 * for signed commits. The private key never passes through this module: signing runs ssh-keygen with
 * the key file or agent the person names, so a passphrase or a hardware-key touch is asked by ssh-keygen.
 */
export type SignatureCheck = { state: 'valid' } | { state: 'invalid'; reason: string } | { state: 'unavailable'; reason: string };

const UNSUPPORTED = /unknown option|illegal option|invalid option|usage: ssh-keygen/i;

function withTempDir<T>(run: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'syntra-sig-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Whether `signature` is a signature over `text` in `namespace` by a key that `allowedSigners` lists for
 * `principal`. ssh-keygen missing or too old is `unavailable`, never `valid`.
 */
export function verifySshSignature(input: { allowedSigners: string; principal: string; namespace: string; text: string; signature: string }): SignatureCheck {
  return withTempDir((dir) => {
    const signers = join(dir, 'allowed_signers');
    const signature = join(dir, 'payload.sig');
    writeFileSync(signers, input.allowedSigners);
    writeFileSync(signature, input.signature);
    const result = spawnSync('ssh-keygen', ['-Y', 'verify', '-f', signers, '-I', input.principal, '-n', input.namespace, '-s', signature], { input: input.text, encoding: 'utf8' });
    if (result.error) return { state: 'unavailable', reason: `ssh-keygen could not run: ${result.error.message}` };
    if (result.status === 0) return { state: 'valid' };
    const detail = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim();
    if (UNSUPPORTED.test(detail)) return { state: 'unavailable', reason: 'this ssh-keygen cannot verify signatures (OpenSSH 8.2 or later is needed)' };
    return { state: 'invalid', reason: detail.split('\n')[0] || `ssh-keygen exited with ${String(result.status)}` };
  });
}

/**
 * Signs `text` in `namespace` with the key at `keyPath` (a private key, or a public key whose private
 * half is in ssh-agent). ssh-keygen talks to the terminal itself for a passphrase or a touch.
 */
export function signWithSshKey(input: { keyPath: string; namespace: string; text: string }): { ok: true; signature: string } | { ok: false; reason: string } {
  return withTempDir((dir) => {
    const payload = join(dir, 'payload');
    writeFileSync(payload, input.text);
    const result = spawnSync('ssh-keygen', ['-Y', 'sign', '-f', input.keyPath, '-n', input.namespace, payload], { stdio: ['inherit', 'pipe', 'pipe'], encoding: 'utf8' });
    if (result.error) return { ok: false, reason: `ssh-keygen could not run: ${result.error.message}` };
    if (result.status !== 0) return { ok: false, reason: `ssh-keygen could not sign: ${`${result.stderr ?? ''}`.trim().split('\n')[0] || `exit ${String(result.status)}`}` };
    return { ok: true, signature: readFileSync(`${payload}.sig`, 'utf8') };
  });
}
