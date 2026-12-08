#!/usr/bin/env node
// Turns the JSON of GitHub's `GET /users/{login}/ssh_signing_keys` (read from stdin) into an OpenSSH
// allowed-signers file for that login: the trust root of the first maintainability baseline. Only GitHub
// can add a key to that list (the account owner, signed in), so a pull request cannot widen it.
'use strict';

const login = process.argv[2] ?? '';
if (!/^[A-Za-z0-9-]+$/.test(login)) {
  console.error('trust-root: pass the GitHub login as the only argument');
  process.exit(2);
}
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  const keys = JSON.parse(input);
  if (!Array.isArray(keys)) {
    console.error('trust-root: expected a list of keys');
    process.exit(2);
  }
  const lines = keys
    .map((entry) => (typeof entry?.key === 'string' ? entry.key.trim().split(/\s+/).slice(0, 2).join(' ') : ''))
    .filter((key) => /^(ssh-|ecdsa-|sk-)\S+ [A-Za-z0-9+/=]+$/.test(key))
    .map((key) => `${login} namespaces="syntra-maintainability-approval" ${key}`);
  process.stdout.write(lines.length ? `${lines.join('\n')}\n` : '');
  console.error(`trust-root: ${lines.length} signing key(s) of ${login}`);
});
