# Coding agent hosts

This toolkit writes instructions, rules and hooks for several coding agents ("hosts") and can hand an
approved run to some of them. What it does for each host, and how each claim is known, is kept in one
place: the capability matrix in `src/adapters/common/host-matrix.ts`. Commands read it; there is no per-host
logic elsewhere.

```bash
npx create-syntra hosts list            # the table below
npx create-syntra hosts show copilot    # mechanism, fallback, evidence and source per capability
npx create-syntra hosts check           # host programs on PATH and host files in this project
```

All three only read. `hosts check` looks for the program on PATH and for the host's files in the
project; finding them does not show that the host reads them.

## Matrix

Each cell is the toolkit's support, not the host's feature list, with how it is known in brackets.

| Host | instructions | scoped-rules | skills | policy-hook | mcp | headless-delivery | structured-events | token-usage |
|---|---|---|---|---|---|---|---|---|
| Claude Code | native (generated) | emulated (generated) | native (generated) | native (verified) | native (generated) | native (verified) | native (verified) | native (verified) |
| Codex CLI | native (generated) | emulated (generated) | native (generated) | native (generated) | native (generated) | native (partial) | native (partial) | native (fixture) |
| Cursor | native (docs) | native (generated) | emulated (generated) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| Windsurf | native (docs) | native (generated) | emulated (generated) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| GitHub Copilot | native (docs) | native (generated) | emulated (generated) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| Gemini CLI | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| OpenCode | native (docs) | emulated (generated) | native (generated) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |
| Cline | native (docs) | native (generated) | emulated (generated) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED |

| Support | Meaning |
|---|---|
| native | The toolkit uses the host's own mechanism |
| emulated | The toolkit uses a substitute; `hosts show` names it and what is lost |
| UNSUPPORTED | Nothing is written or run for this host; `hosts show` says what a person can do instead |

| Evidence | Meaning |
|---|---|
| verified | Observed on the installed host (version recorded in the claim) |
| partial | Part of it observed on the installed host |
| generated | Written by the toolkit and covered by its tests; that the host reads it rests on the host's documentation (the source of the claim) |
| fixture | Parsing tested on sample output, not on the host |
| docs | The host's documentation only |

Only Claude Code has delivery, events and token usage observed end to end (2.1.332; delivery and
events again on 2.1.337, 2026-12-07, together with the policy hook denying writes to `.syntra/`). Codex (0.172.0)
was observed without an account: start, failure, timeout and cancellation, but no completed run.
Every other host is unverified on a real installation.

## Claude Code

1. `syntra init --adapter claude-code` (or `init` when `claude` is on PATH).
2. Commit the new files with `.syntra/manifest.json`.
3. Run `claude` in the project (the VS Code extension reads the same files). The instructions in
   `.claude/CLAUDE.md` and the rules load at start; skills and agents load when they apply.
4. Workflows are slash commands: `/spec`, `/plan`, `/build`, `/test`, `/fix-issue`, `/debug`,
   `/review`, `/simplify`; `deploy` is a skill.
5. The policy hook runs before each tool call. It asks you before destructive and publishing commands
   and denies writing credentials and Syntra's state. Your existing `allow` rules are kept, and
   `setup` warns about broad ones. Commands are checked through wrappers (`sudo`, `env`, `xargs` …),
   `bash -c`, `$(…)`, scripts the command runs, `npm run` scripts and git aliases. When part of a
   command cannot be checked, for example `bash "$SCRIPT"` or a script over 256 KB, the hook asks
   and says why (`syntra.command-unchecked`).
6. A project can make the hook stricter in `.syntra/policy.json` (see below); run `update` after
   changing it.

Check: `syntra hosts check`, then in Claude Code `/hooks` lists the `PreToolUse` hook.

## Codex

1. `syntra init --adapter codex`.
2. Run `codex` in the project, **trust the project**, then approve the hooks with `/hooks`. Codex
   loads project configuration (`.codex/config.toml`, `.codex/hooks.json`) only in trusted projects.
3. Instructions are in `AGENTS.md`; workflows are skills: `$spec`, `$plan`, `$build`, `$test`,
   `$fix-issue`, `$debug`, `$review`, `$simplify`, `$deploy-workflow`.
4. The project runs with the `workspace-write` sandbox and `on-request` approvals.

Status: generated and covered by tests; no signed-in Codex session was recorded in this release
([KI-06](../releases/KNOWN-ISSUES.md)). Please report what you see ([Feedback](../getting-started/FEEDBACK.md)).

## Project restrictions (`.syntra/policy.json`)

A person can add restrictions for the project; agents cannot write under `.syntra/`. Each list only
adds rules that ask for approval, so the file can make the policy stricter and never looser:

```json
{
  "protectedBranches": ["release/*", "develop"],
  "productionHosts": ["*.prod.example", "10.20.30.40"],
  "databaseWriteCommands": ["npm run db:migrate *", "liquibase * update *"],
  "databaseClients": ["psql", "mysql"],
  "secretFiles": [".env*", "config/*.key"]
}
```

| Key | Asks before |
|---|---|
| `protectedBranches` | pushing to the branch (also `HEAD:x`, `+x`, `:x`, `--delete x`), `push --mirror`/`--all`, and `branch -d/-D/-f/-m/-c`, `checkout -B`, `switch -C`, `update-ref refs/heads/x` on it |
| `productionHosts` | any command that names the host, as a whole host name (`db.prod.example`, not `db.prod.example.org`) |
| `databaseWriteCommands` | commands matching the token glob, also through wrappers, scripts and `npm run` |
| `databaseClients` | the client with a statement that writes or runs code (`insert`, `update`, `delete`, `merge`, DDL, `grant`, `call`, `exec`, `begin` …), or with statements it reads from a file (`-f`, `@file`, `< file`) or a pipe; a statement the hook cannot see may write |
| `secretFiles` | reading or writing the file with the host's file tools, or naming it in a command (`cat`, `source`, `< .env`, `> .env` …) |

Patterns use the same glob as policy rules: `*` matches within one path segment or token. `setup` and
`update` stop when the file has a key other than these five (`allow`, `exclude`, `disable`, `override`
and similar keys are refused as attempts to loosen the policy), a negated pattern such as `!main`, or a
pattern that would match everything. Editing the file changes the recorded catalog digest, so `update`
reports a change and writes the new hook policies.

Limits: a host or branch that only a variable or a git remote name holds (`ssh "$HOST"`, `git push
origin` with `origin` on a production host) is not recognised, and a secret file read by a program on
its own (`grep -r KEY .`) is not seen.

## Rules for several hosts

`spec agents` and `design export` write one body in each host's own format. With no host named they
write the four original hosts (Claude Code, Codex, Cursor, Windsurf), with the same bytes as before.
Other hosts are written only when named:

```bash
npx create-syntra spec agents --host copilot,opencode,cline
npx create-syntra design export --agent cline
```

| Host | File | Scoped rule (design) | On-demand rule (spec) |
|---|---|---|---|
| Claude Code | `.claude/skills/<name>/SKILL.md` | skill, by description | skill |
| Codex | `.agents/skills/<name>/SKILL.md` | skill, by description | skill |
| OpenCode | `.opencode/skills/<name>/SKILL.md` | skill, by description | skill |
| Cursor | `.cursor/rules/<name>.mdc` | `globs` | `alwaysApply: false`, by description |
| Windsurf | `.windsurf/rules/<name>.md` | `trigger: glob` | `trigger: model_decision` |
| GitHub Copilot | `.github/instructions/<name>.instructions.md` | `applyTo`, braces expanded | `applyTo: "**"`: loaded on every task |
| Cline | `.clinerules/<name>.md` | `paths`, braces expanded | no conditions: always active |
| Gemini CLI | none | UNSUPPORTED | UNSUPPORTED |

A host with no rule format is reported as `UNSUPPORTED` with its fallback, and the command exits 2
so a script notices. For Gemini CLI the fallback is to let it read `AGENTS.md` as well, by setting
`"context": { "fileName": ["AGENTS.md", "GEMINI.md"] }` in `.gemini/settings.json`. The toolkit does
not edit that file or `GEMINI.md`, `.github/copilot-instructions.md` or any other file the user owns.

## Delivery

`run deliver --host` works for `claude-code` and `codex`. For any other known host it refuses with
`UNSUPPORTED` and the fallback: deliver with one of those two, or let a person run the plan in the host
and then run the gates. The gates decide PASS whatever a host reports.

## Limits

- Only Claude Code is verified end to end, on macOS. Nothing here is verified on Linux or Windows hosts.
- The rule formats of Cursor, Windsurf, Copilot, OpenCode and Cline follow their documentation (sources
  in `hosts show`); none was observed reading the files.
- Hooks, MCP configuration and delivery exist only for Claude Code and Codex.
