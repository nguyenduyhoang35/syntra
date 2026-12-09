# Installation guide

## Requirements

| | Needed | Checked by `diagnose` |
|---|---|---|
| Node.js | 20 or later (20.11+ for per-test reports with `node --test`) | `node` (FAIL below 20) |
| OS | macOS, Linux or Windows | `platform` (WARN elsewhere) |
| git | Recommended: review and undo with git; needed for regression gates and `impact` | `git` |
| Claude Code and/or Codex | To use what Syntra installs; not needed to install it | `host.claude-code`, `host.codex` |
| Project directory | Must exist and be writable | `project` |

`diagnose` also reports existing Claude Code or Codex configuration, the state of a Syntra install, and
whether this machine can run the optional OS sandbox.

## Install the package

See [Quick Start](QUICK-START.md#1-install-syntra). The package has four runtime dependencies (`ajv`,
`yaml`, `smol-toml`, `spdx-expression-parse`), no install scripts, and needs no network after
installation, except for the opt-in features listed in [Privacy](../security/PRIVACY.md).

## What `init` and `setup` change in a project

Nothing before you confirm. `syntra diff` shows the same list with full diffs and writes nothing.

| Host | Files |
|---|---|
| Claude Code | a marked section in `.claude/CLAUDE.md`; `.claude/rules/`, `.claude/skills/`, `.claude/agents/`, `.claude/commands/`; the policy hook in `.claude/hooks/` and `.claude/settings.json` (merged with yours: `ask`/`deny` permission rules and the `PreToolUse` hook) |
| Codex | a marked section in `AGENTS.md`; `.agents/skills/`, `.codex/agents/`; `.codex/config.toml` and `.codex/hooks.json` (merged) |
| Both | `.syntra/manifest.json` (commit it); `.syntra/transactions/`, `.syntra/backups/`, `.syntra/runs/` and `.syntra/reports/` (local) |

Rules for existing files:

- **JSON settings** are merged: your keys stay, Syntra adds its own.
- **Instruction files** (`CLAUDE.md`, `AGENTS.md`) get a section between markers; your text outside
  the markers is never touched.
- **A file of yours where Syntra wants to write one** is left alone; the new one is written as
  `<file>.syntra.new` (`--strategy skip` writes nothing; `--strategy backup-overwrite` overwrites after
  a backup).
- **MCP servers** are written only when you enable them (`--enable-tool tool.mcp-github`).

## Permissions it asks for

Syntra itself runs only when you run it, with your user's rights, and writes only inside the project
(plus, for `pack approve`, a key in your user configuration directory). It starts no service, changes
no global Claude Code or Codex settings, and installs nothing into the hosts themselves.

What it configures for the agent:

- Claude Code: `ask` for destructive commands and publishing, `deny` for writing credentials and
  Syntra's own state; no `allow` list (your existing allow rules stay as they are).
- Codex: `workspace-write` sandbox with `on-request` approvals, and the same hook.

## If the install fails

The install is one transaction: a failure part-way undoes everything already written. If the process
was killed, `doctor` reports `PENDING_TRANSACTION`; run `syntra rollback`.

## Remove it

`syntra uninstall`, then `npm uninstall -g create-syntra`. See
[Upgrade and rollback](../releases/UPGRADE-ROLLBACK.md#uninstall).
