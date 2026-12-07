# Threat model

What Syntra protects, from whom, how, and what it does not protect. The runtime details (signed run
artifacts, approvals, OS sandbox) are in the [runtime threat model](../v2/11-runtime-threat-model.md);
this page covers the whole product and points there.

Status words: **Enforced** (code plus a test that fails if it stops working), **Partial** (enforced
for the cases tested, with stated gaps), **Not protected** (a stated limit).

## What Syntra is, for security purposes

A command-line program that you run. It writes configuration into a project (rules, skills, agent
definitions, a policy hook for Claude Code and Codex), runs the project's own tools as quality gates,
and keeps evidence under `.syntra/`. It runs no service, has no account, and sends nothing anywhere
on its own ([Privacy](PRIVACY.md)).

## Assets

| Asset | Where |
|---|---|
| Your project's files, especially ones Syntra changes (`CLAUDE.md`, `AGENTS.md`, `.claude/settings.json`, `.codex/config.toml`) | The project |
| Credentials: SSH and cloud keys, npm and GitHub tokens, `.env` files | Home directory, project |
| The run-signing key and pack approvals | User configuration directory, outside the project |
| Evidence: gate records, run logs, transcripts | `.syntra/` |
| The published package and its integrity | npm, GitHub |

## Actors and boundaries

| Actor | Trust |
|---|---|
| You, at a terminal | Trusted: you start installs, approvals and releases |
| Syntra's CLI | Trusted code, running as you |
| The AI agent (Claude Code, Codex) and the programs it starts | Not trusted to be right: it can make mistakes or follow instructions planted in files it reads (prompt injection). Runs as you unless isolated |
| The project's content (code, dependencies, documents) | Not trusted: may contain planted instructions or a malicious dependency |
| Catalog packs from a registry | Not trusted until you approve one; pinned by commit and digest |
| npm registry, GitHub | Distribution channel; integrity via provenance and the release checks |

The main boundary is between you (who decides) and the agent (who acts). The policy hook stands on
it for the agent's tool calls; the OS sandbox, where available, for everything the agent runs.

## Threats

### Installation and removal

| ID | Threat | Control | Status | Evidence |
|---|---|---|---|---|
| I-1 | Setup silently overwrites your files | Merge JSON, marked sections for instructions, `<file>.syntra.new` beside a file you wrote, `diff` and a confirmation first | Enforced | `tests/installer/installer.test.ts`, `edge-cases.test.ts` |
| I-2 | A failed or killed install leaves a half-written project | One transaction with a journal and backups; failure undoes it; an interrupted one is reported and rolled back | Enforced | `tests/installer/*`, `doctor` `PENDING_TRANSACTION` |
| I-3 | Rollback or uninstall discards your later edits | Refused unless `--force` when a file changed after the transaction | Enforced | `tests/installer/uninstall.test.ts` |
| I-4 | A planted symlink or hard link makes Syntra write outside the project | Every write resolves paths inside the project and refuses links that leave it; checked again at write time | Enforced | `tests/security/project-boundary.test.ts`, `hardlink-permissions.test.ts`, `toctou.test.ts` |
| I-5 | A forged transaction journal makes rollback delete or restore arbitrary files | Journals are validated; an invalid one is reported, never acted on | Enforced | `INVALID_TRANSACTION`, installer tests |
| I-6 | Installing the package runs code | The package has no install scripts; the docs install with `--ignore-scripts` | Enforced | `scripts/verify-package.cjs` check `package-no-install-scripts` |

### The agent at work

| ID | Threat | Control | Status | Evidence |
|---|---|---|---|---|
| A-1 | The agent runs a destructive or publishing command (`rm -rf`, `git push --force`, `npm publish`, `DROP TABLE`) | The policy hook makes the host ask you first | Enforced for tool calls through the host | `tests/e2e/policy-hook.test.ts`; real Claude Code 2.1.337 ([readiness report §C](../audits/SYNTRA-TWO-CHANNEL-READINESS.md)) |
| A-2 | The agent writes a credential into a file | Known credential formats in file edits are denied | Partial: pattern-based | `policy-engine.test.ts` |
| A-3 | The agent edits Syntra's state, host settings or git hooks to give itself more rights | Denied for file tools and for shell commands that name those paths | Partial: shell commands are parsed, not executed | Policy tests; real-host probe (Write and `echo >` into `.syntra/` denied) |
| A-4 | The agent approves its own plan or step | Approvals need an interactive terminal and the id typed back | Enforced | Runtime threat model T11 |
| A-5 | The agent forges or edits evidence (a FAIL into a PASS) | Run events and artifacts are signed with a key outside the project | Enforced against edits; see A-6 | Runtime threat model T1–T14 |
| A-6 | A program the agent starts (`node script.js`, a test, a build script) does any of the above | Without isolation: nothing. With `--isolation restricted`: the kernel denies keys, credentials, `.syntra/`, host settings, writes outside the workspace | **Not protected** without isolation; Partial with it (macOS, Linux with bubblewrap; experimental) | [KI-01](../releases/KNOWN-ISSUES.md); [runtime isolation](../guides/runtime-isolation.md) |
| A-7 | Prompt injection in project files steers the agent | Rules tell the agent to treat file content as data; the hook still applies to what it then does | Partial: model behaviour, not enforced | Not testable as a guarantee |
| A-8 | An isolated agent sends what it can read over the network | Network deny-all is available; with network allowed there is no domain allowlist | Not protected when network is allowed | [KI-03](../releases/KNOWN-ISSUES.md) |

### Gates and evidence

| ID | Threat | Control | Status | Evidence |
|---|---|---|---|---|
| G-1 | A gate passes because the tool is missing or the command does nothing | Missing tool and no-op commands are `NOT_VERIFIED`, never PASS; exit code 2 | Enforced | `gate-engine.test.ts` |
| G-2 | A test "proves" a fix it does not reproduce | `gate.regression-proof` runs the new tests on the base commit; they must fail there and pass now | Enforced | `tests/e2e/sample-workflows.test.ts` (W4) |
| G-3 | A project script lies (a test script that always exits 0) | Not detected: gate commands are project code | Not protected | Review gate commands |
| G-4 | Secrets end up in logs, transcripts or bug reports | Redaction of keys, tokens, JWTs, credentials in URLs, assignments, e-mail addresses and phone numbers; home directory replaced by `~` in bug reports | Partial: pattern-based | `tests/unit/shared/redact.test.ts`, `diagnose` tests |

### Catalog packs and tools

| ID | Threat | Control | Status | Evidence |
|---|---|---|---|---|
| P-1 | A pack changes after you approved it | Pinned by commit and digest; changed content needs approval again | Enforced | `tests/unit/app/packs.test.ts` |
| P-2 | A remote registry points a pack at your local files or SSH keys | Remote registries may name `https://` repositories only | Enforced | packs tests |
| P-3 | An MCP server or third-party tool leaks data | Off unless you enable it; enabling writes the configuration you then review | Partial: the tool's own behaviour is out of scope | `--enable-tool` |

### Supply chain and release

| ID | Threat | Control | Status | Evidence |
|---|---|---|---|---|
| S-1 | The tarball contains files it should not (secrets, `.env`, tests, local state) | Allow-list of files; secret scan of the packed tarball | Enforced | `release:check`, `scripts/verify-package.cjs` |
| S-2 | A vulnerable dependency | Four runtime dependencies; `npm audit` must report no high or critical | Enforced at release | `release:check` |
| S-3 | A release published from an unreviewed state | Release workflow runs `release:check` (clean tree, CI, owner approval file) and publishes with provenance under the channel's dist-tag | Partial: branch protection is the owner's setting ([KI-12](../releases/KNOWN-ISSUES.md)) | `tests/security/workflows.test.ts` |
| S-4 | A workflow injects untrusted input into a shell | Inputs are passed through `env`, never `${{ }}` inside `run:` | Enforced | `tests/security/workflows.test.ts` |

## Residual risks

1. **Same account (A-6).** Without the OS sandbox, the agent's programs can do anything you can.
   The policy hook is a guard rail for the agent's own tool calls, not a security boundary, and is
   never described as a sandbox.
2. **Isolation is experimental and partial.** macOS and Linux with bubblewrap only; Windows has none;
   Claude Code with a subscription login cannot sign in inside the macOS sandbox ([KI-02](../releases/KNOWN-ISSUES.md)).
3. **Pattern-based protection (A-2, G-4).** A secret in an unknown format is neither blocked nor
   redacted.
4. **Model behaviour (A-7).** No configuration guarantees how a model reacts to planted instructions.
5. **No independent security review** has been done. Statuses here are the maintainer's, from the
   tests listed; they are not a sign-off.

## Reporting

See [SECURITY.md](../../SECURITY.md).
