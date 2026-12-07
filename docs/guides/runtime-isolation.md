# Runtime Isolation (experimental)

`run deliver` can start the agent's host CLI inside an operating-system sandbox, so code the agent
runs cannot read your keys and credentials, change the toolkit's run state, or approve its own work.
Decision and limits: [ADR-017](../v2/10-architecture-decisions.md#adr-017-runtime-isolation-w22-09);
test results: [security report](../v2/12-runtime-isolation-security-report.md).

## Three different things

| | What it is | What it stops | What it does not stop |
|---|---|---|---|
| Policy hook | A check the host runs before each tool call (`Bash`, file edits, reads) | Mistakes: destructive or publishing commands, credentials written to files, edits to `.syntra/`, host settings and git hooks | Programs the agent runs; any action when the host does not run the hook. It is not an OS boundary |
| OS sandbox (`--isolation restricted`) | The kernel confines the host process and every child | Reading keys and credentials, writing outside the workspace, writing `.syntra/`, git hooks and host configuration, signalling your processes, network (deny-all) | Anything under the same account that the profile leaves open (see Known limits) |
| Threat model | The written list of attacks and assumptions | Nothing by itself | — ([docs/v2/11](../v2/11-runtime-threat-model.md)) |

## Install

Nothing to install. On macOS the toolkit uses the built-in `/usr/bin/sandbox-exec`; no Docker, no
administrator rights, no new OS user.

## Profiles

| Profile | What you get | Where |
|---|---|---|
| `none` (default) | Today's behaviour; the agent runs as a normal process of your account. Nothing is claimed | Everywhere |
| `restricted` | Kernel sandbox, same OS account: workspace read/write, home and temporary directories closed, key and credentials closed, `.syntra/`, git hooks and host configuration read-only, no signals to your other processes, optional network deny-all | macOS (Seatbelt); Linux with bubblewrap |
| `isolated` | Separate OS user | Not available: needs an administrator to create the user; refused with the reason |

A profile that cannot be enforced is refused and nothing starts. The toolkit never falls back to a
weaker profile.

## Check what this machine supports

```bash
npx create-syntra isolation check                         # platform matrix + restricted
npx create-syntra isolation check --isolation isolated    # exit 2: not enforceable here
npx create-syntra isolation check --network deny --json
```

The output lists the requested profile, the provider and platform, each control with SUPPORTED /
PARTIAL / UNSUPPORTED / NOT_VERIFIED and its reason, and why a profile is refused.

## Run with a profile

```bash
npx create-syntra run deliver <run-id> --host claude-code --isolation restricted
npx create-syntra run deliver <run-id> --host codex --isolation restricted --network deny
npx create-syntra run deliver <run-id> --host codex --isolation restricted --pass-env MY_VAR,OTHER
```

`run deliver` prints the requested and applied profile, the provider, what is enforced and what is
not. The same report is stored as signed evidence of the run (variable names only, never values).

- The agent reports steps with `run event` as usual; inside the sandbox the request goes to an inbox
  that the toolkit checks and signs. Approvals and verdicts from the agent are refused and listed.
- Approve steps yourself with `run approve-step` in your own terminal.
- Only these variables reach the agent: `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `LANG`, `TERM`,
  `TZ`, `COLORTERM`, `NO_COLOR`, `LC_*`, the host's own model settings (`ANTHROPIC_*` and `CLAUDE_*`
  for Claude Code; `OPENAI_*` and `CODEX_*` for Codex; never the other host's), and names you pass
  with `--pass-env`.
- `--network deny` blocks all IP traffic, including the model API; real hosts need allow (default).
- With the network allowed, any program the agent runs can read the host's model API key and send it,
  or project files, anywhere. The sandbox limits what can be read, not where it can be sent: use a key
  with a spending limit, and `--network deny` for work that does not need the model API.

## Platform support

| Platform | `restricted` | `isolated` |
|---|---|---|
| macOS | PARTIAL: kernel-enforced, same OS account; tests pass on macOS 26.2 only | UNSUPPORTED |
| Linux | PARTIAL: bubblewrap, when unprivileged user namespaces are allowed; tests pass on two aarch64 kernels (Ubuntu 24.04 VM with an AppArmor profile for bwrap, Debian 12 VM with default settings) and an x86_64 GitHub runner (Ubuntu 22.04, in CI); other distributions NOT_VERIFIED | UNSUPPORTED |
| Windows | UNSUPPORTED: no provider | UNSUPPORTED |

`isolation check` runs a live probe and reports what this machine enforces. PARTIAL means the
sandbox holds for the tested attacks, not that it separates the agent from your account.

## Known limits

Inside the sandbox the agent cannot write `.git/hooks`, `.git/config`, `.claude/settings*.json`,
`.claude/hooks`, `.codex/config.toml`, `.codex/hooks*` or `.mcp.json`. Git and the hosts run these
later outside the sandbox. As a result, a host's "don't ask again" choice may not be saved during an
isolated run (NOT_VERIFIED with the real hosts).

Same OS account; system folders (`/etc`, `/usr`, `/Applications`, …) stay readable; the workspace is
writable; no domain allowlist; a deliberately escaping process (fast double fork with a cleared
environment) can outlive the run but stays sandboxed; Apple marks `sandbox-exec` as deprecated (the
toolkit probes it before every run); Codex's own sandbox cannot start inside another sandbox.

Real hosts under the sandbox (macOS, 2026-12-07): Claude Code 2.1.337 starts once it has a private
temporary directory (the toolkit sets `CLAUDE_CODE_TMPDIR` inside the scratch area), but when it is
signed in with a claude.ai subscription it reports "Not logged in", because the sandbox closes the
stored login ([KI-02](../releases/KNOWN-ISSUES.md)). With an API key passed by `--pass-env
ANTHROPIC_API_KEY` it is expected to work; NOT_VERIFIED. Codex under the sandbox: NOT_VERIFIED.

On Linux: install bubblewrap (`apt install bubblewrap`). Ubuntu 24.04 and later restrict
unprivileged user namespaces with AppArmor; there `isolation check` reports `restricted` UNSUPPORTED
with the bwrap error until an administrator allows bwrap. Do not lower the restriction for the whole
system to get past it; ask the administrator. Differences from macOS: a hidden directory looks empty
instead of refusing; a program the agent writes into the workspace or scratch area can run (inside
the sandbox); no seccomp filter. A git hook or host settings file that does not exist when the run
starts (often `.mcp.json` or `.claude/settings.local.json`) can be created, because bubblewrap can only
protect paths that exist.

To verify Linux yourself: `scripts/verify-linux-isolation-vm.sh` creates a Debian 12 VM with
[lima](https://lima-vm.io) and runs the isolation tests there as an unprivileged user, with no container
and no change to the VM's security settings. `scripts/verify-linux-isolation.sh` runs them in a
container on a Docker host; with `--fail-closed` it checks that a host that blocks bwrap refuses
`restricted`. Still to verify: x86_64, Ubuntu 22.04 and 24.04 hosts (24.04 needs an administrator to
allow bwrap), Fedora (SELinux), and a CI runner.

macOS: the sandbox does not close the security daemon. Keychain items whose access list lets any
program read them may be reachable (NOT_VERIFIED). Closing it would also cut the host off from its
own sign-in.
