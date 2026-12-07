# Privacy and network use

## Telemetry

None. Syntra collects no usage data, crash reports or analytics, and has no setting to turn them on.
There is nothing to opt out of. If telemetry is ever added, it will be off unless you turn it on, and
this page will say exactly what is sent.

## What stays on your machine

Everything Syntra writes:

| Where | What |
|---|---|
| The project | The installed configuration, `.syntra/manifest.json`, and under `.syntra/`: transaction journals and backups, gate runs and their logs, run evidence and transcripts, specs' state, project memory, pack approvals |
| `<user config>/syntra/` | Signing keys for runs and pack approvals. macOS `~/Library/Application Support/syntra`, Linux `$XDG_CONFIG_HOME/syntra` (default `~/.config/syntra`), Windows `%APPDATA%\syntra` |

Logs, transcripts and evidence are redacted before they are stored: private keys, access tokens (GitHub,
Slack, AWS, `sk-…` style keys), JWTs, credentials in URLs, `password=`/`token=`-style assignments,
e-mail addresses and phone numbers. Redaction is pattern-based: it reduces accidental disclosure and
does not prove a text is clean. `syntra diagnose --bug-report` also replaces your home directory with
`~`. Read a report before you share it.

## When Syntra uses the network

Only in these cases, each started by you:

| When | What connects where | Code |
|---|---|---|
| `pack add` / `pack update` from a registry you configured | Downloads that registry's `index.json` (https) and clones the pack's git repository | `src/app/packs.ts` |
| A journey gate you configured | Waits for your project's server at the URL you set, usually `http://localhost:…` | `src/quality/runtime-gates.ts` |
| `gate.dependency-audit` in a project with `package-lock.json` | Runs `npm audit`, which sends the dependency list to the npm registry (npm's behaviour) | the project's tool |
| Any gate | Runs your project's own build, test and lint commands, which may use the network | the project's tools |
| `create --codegraph` (experimental) | Runs the third-party CodeGraph setup with `npx` (downloads it) | `src/app/create.ts` |
| `foundation verify` on a template (maintainers) | Creates a project from the template and runs its test command, which installs dependencies | `src/app/foundation.ts` |

Every other command (`init`, `setup`, `diff`, `update`, `doctor`, `diagnose`, `rollback`,
`uninstall`, `catalog`, `explore`, `report`, …) works offline. `tests/security/network-boundary.test.ts`
fails if a network call appears anywhere in the source other than the two files listed above.

## The hosts

Claude Code and Codex send your prompts and the files they read to their model providers; that is
how they work and it is governed by their terms, not by Syntra. Syntra does not change where they send
data. MCP servers in the catalog (GitHub, Slack, Sentry, …) are written into the configuration only
when you enable them with `--enable-tool`, and then connect to their services.

## Removing your data

`syntra uninstall` restores the project files; delete `.syntra/` and `<user config>/syntra/` yourself
to remove the rest. Nothing exists anywhere else.
