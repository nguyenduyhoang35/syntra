import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface TestKey {
  /** Private key file, without a passphrase (test only). */
  privateKey: string;
  /** `ssh-ed25519 AAAA…` */
  publicKey: string;
  /** One allowed-signers line for `principal`. */
  signer: (principal: string) => string;
}

/** A throwaway ed25519 key pair made with ssh-keygen in a temporary directory. */
export function testKey(name: string): TestKey {
  const dir = mkdtempSync(join(tmpdir(), 'ssh-key-'));
  const privateKey = join(dir, name);
  const made = spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', privateKey], { encoding: 'utf8' });
  if (made.status !== 0) throw new Error(`ssh-keygen failed: ${made.stderr}`);
  const publicKey = readFileSync(`${privateKey}.pub`, 'utf8').trim().split(/\s+/).slice(0, 2).join(' ');
  return { privateKey, publicKey, signer: (principal) => `${principal} namespaces="syntra-maintainability-approval" ${publicKey}\n` };
}
