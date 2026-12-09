# CLI reference

Every command of Syntra's CLI. The package installs it as `syntra` and `create-syntra` (the same
program); with npx, `npx create-syntra@preview <command>`. From a source checkout, `node bin/cli.js
<command>`. Do not run `npx syntra`: that npm name belongs to an unrelated package. The everyday
commands are in `--help`; the rest in `--help --all` or `<command> --help`.

## Channels and experimental commands

`syntra --version` prints the version and its channel: `2.2.0-preview.N` is the Technical Preview,
`2.2.0-beta.N` the Private Beta, a version without a suffix is stable.

| | Technical Preview | Private Beta and stable |
|---|---|---|
| Supported commands | run | run |
| Experimental commands | run, with a notice on stderr | refused unless `--experimental` or `SYNTRA_EXPERIMENTAL=1`; then run with the notice |

Supported: `help`, `version`, `init`, `setup`, `diff`, `update`, `doctor`, `diagnose`, `rollback`,
`uninstall`, `gates`, `report`, `hosts`, `isolation`, `catalog`, `explore`. Every other command is
experimental. `run event`, which an agent calls during a `run deliver` a person started, is always
let through. The notice is not printed with `--json`.

## Project setup

| Command | What it does |
|---|---|
| `init [dir]` | First run: the checks of `diagnose`, the hosts found on PATH (or Claude Code), every change, then installs after you confirm; stops without writing when a check fails. Takes the setup options |
| `diagnose [dir] [--json] [--bug-report]` | Node.js, OS, project, git, existing host configuration, the install, Claude Code and Codex on PATH, OS sandbox; each problem with its fix; exit 1 on a FAIL. `--bug-report` prints redacted Markdown with the home directory as `~` |
| `[name] [options]` or `create <name>` | *Experimental.* Create a project from a template and install the AI configuration |
| `setup [dir]` | Add the configuration to an existing project; asks before writing (`--yes` to skip, `--dry-run` to only plan) |
| `diff [dir]` | Show the plan and a unified diff of every change; writes nothing |
| `update [dir]` | Update an installation to this version's catalog, keeping its adapters and profile; files you changed are kept and the new version is written next to them |
| `doctor [dir]` | Check managed files and sections against `.syntra/manifest.json` |
| `rollback [dir] [--force]` | Restore the state before the latest install, byte for byte |
| `uninstall [dir] [--force]` | Roll back every install transaction, newest first: the project as before the first setup. `.syntra/` is kept (backups, journals, your gate runs and specs) |
| `catalog validate [dir]` | Validate a catalog (schemas, references, policies, context budget) |

### Create options

| Option | Values |
|---|---|
| `-t, --type` | `backend`, `frontend`, `fullstack`, `mobile` |
| `-f, --framework` | backend: `express`, `nestjs` · frontend: `nextjs`, `vite` · mobile: `expo`, `cli` |
| `-u, --ui` | frontend only: `shadcn`, `antd`, `chakra`, `semantic` |
| `-T, --tier` | `starter`, `standard`, `strict` (selects the profile) |
| `-d, --db` | `postgresql`, `mysql`, `sqlite`, `none` |
| `-H, --honesty` | include the honesty rule |
| `-c, --codegraph` | run the third-party CodeGraph installer (needs network) |
| `-y, --yes` | use defaults, no prompts |

### Setup and update options

| Option | Meaning |
|---|---|
| `-a, --adapter claude-code,codex` | hosts to generate for (default: the hosts already configured, otherwise Claude Code) |
| `--profile <id>` | `profile.starter`, `profile.standard` (default), `profile.strict` |
| `--strategy <s>` | conflicts: `write-new` (default: writes `<file>.syntra.new` next to yours), `skip`, `backup-overwrite` |
| `--enable-tool <id>` | opt in to an MCP server, for example `tool.mcp-github` |

What gets installed follows the project's stack: agents and rules for mobile, web or a particular
framework (React Native, Prisma, NestJS, Express…) are installed only where that stack is detected,
and projects in other languages get database rules that name no ORM. To leave out an entry that fits
the stack but not the team (its own branching model, for example), commit `.syntra/selection.json`:

```json
{ "exclude": { "rule.git-workflow": "We follow our own release branches", "agent.copywriter-seo": "Internal tool, no public pages" } }
```

Only agents, skills, rules and workflows can be left out, each with a reason; an unknown id, another
kind or an empty reason stops `setup` and `update`. Every run lists what the file leaves out
(`W_PROJECT_EXCLUDES`). An entry you leave out after setup is removed by the next `update`;
a file of it that you edited is kept for you to review.

## Workspaces: many repositories in one folder (experimental)

A team often keeps its repositories side by side (`api-service/`, `web-app/`, `billing-service/`).
`workspace` runs the install lifecycle on each of them; it chose a command of its own over a
`--workspace` flag so that `setup [dir]` keeps meaning exactly one project.

| Command | What it does |
|---|---|
| `workspace list [dir]` | The repositories found and whether each is set up |
| `workspace diff [dir]` | Each repository's plan with diffs; writes nothing |
| `workspace setup [dir]` | Plans every repository, asks once for all of them (`--yes` to skip, `--dry-run` to only plan), then applies each. Takes the setup options, for every repository |
| `workspace update [dir]` | `update` for each repository with its own recorded adapters and profile; a repository never set up is skipped |
| `workspace doctor [dir]` | `doctor` for each repository; one not set up or with an issue makes the exit code 1 |
| `workspace rollback [dir] --repo <names> \| --all [--force]` | Undo the latest transaction of the named repositories, or of every set-up repository with `--all` |

- **Which repositories.** Without a workspace file: every child folder of `dir` (default: the current
  folder) that is a git work tree (`.git` folder or file), sorted by name. Hidden folders,
  `node_modules` and the folder itself are not taken. With `.syntra/workspace.json` in `dir`, exactly
  the listed folders, in that order: `{ "repos": ["api-service", "web-app", "services/billing"] }`.
  `"."` adds the folder itself. Unknown keys, paths outside `dir`, folders that are not git work
  trees, duplicates and an empty list are refused. `--repo a,b` picks some of them.
- **Each repository is its own project.** Its stack, `.syntra/selection.json`, `.syntra/gates.json`,
  manifest, rollback history, installed packs and pack approvals are its own; the workspace shares no
  configuration and no trust between repositories. Approve a pack in each repository that uses it.
- **Failures.** A repository that fails (an invalid selection file, a modified file on rollback) is
  reported and the others still run. The summary has one line per repository (`ok`, `skipped`,
  `FAILED`) and the exit code is 1 when any failed.

## Planning and analysis (experimental)

| Command | What it does |
|---|---|
| `plan "<task>"` | Propose a plan: domains, agents, skills, gates and estimated cost, with the reasons; `--mode`, `--domain`, `--agent`, `--exclude-agent`, `--allow-tools`, `--budget`, `--approve-at`, `--json`; `--files`, `--changed`, `--since` add impact analysis |
| `explain <plan-id>` | Show a saved plan with its explanation |
| `impact [files...]` | What changed files touch: modules, areas, risk, related tests, CODEOWNERS owners; without files it reads uncommitted git changes, `--since <ref>` diffs against a ref |

## Quality gates

`gates list|run|history [dir]`: `list` shows every gate, whether it is supported for this project and
the command it would run; `run` executes the required gates (profile plus
`.syntra/gates.json`) and writes redacted, checksummed evidence; exit code 0 PASS, 1 FAIL,
2 NOT_VERIFIED. Options: `--gate`, `--skip`, `--run`, `--profile`, `--json`.

Gate commands come from your configuration first, then your `package.json` scripts, then the default
of your stack (see [docs/v2/16](../v2/16-language-packs.md)). A gate with no command, or whose tool is
missing, is NOT_VERIFIED with the reason and the fix, never PASS.

Runtime verification gates (opt-in): `gate.contract-compat` compares interface contracts with the base
commit, and `gate.runtime-journey` runs user journeys in headless Chrome. See
[runtime verification](runtime-verification.md).

Regression gates compare the working tree with the commit it starts from (merge base with
`origin/HEAD`, `main` or `master`; `gates["<id>"].base` to change): `gate.no-regression` (no test that
passed there fails, is skipped or disappears), `gate.regression-proof` (a test fails before the
change and passes after it) and `gate.coverage-no-drop`. `profile.strict` requires them; with the other
profiles run them with `--gate`, or add them to `required` in `gates.json`. For Maven and Gradle,
`gates["gate.regression-proof"].select = "changed-tests"` runs only the test classes the change adds or
modifies. See [docs/v2/17](../v2/17-regression-gates.md).

External findings (opt-in): `gate.findings` reads a SARIF 2.1.0 report from any linter, static analyser or
project checker and fails only on results that are new or more severe than `.syntra/findings-baseline.json`.
Configure it in `gates.json` as `gates["gate.findings"] = { "command": "<tool that writes SARIF>", "artifact":
"<path or glob>" }` (default artifact `.syntra/reports/findings.sarif`) and add it to `required`.

| Command | What it does |
|---|---|
| `gates findings check [dir] [--base ref] [--repository host/owner/name] [--trust-root file]` | Compare the current report with the baseline: exit 0 when nothing is new or more severe, 1 when something is, 2 when not verified. `--base` also fails on baseline growth against that revision without a signed approval |
| `gates findings baseline [dir]` | Rewrite the baseline to accept exactly the current findings (fixed ones are dropped). Against a base, anything added is growth |
| `gates findings approve --base ref --by principal --key ssh-key --reason "why"` | A person signs the exact baseline growth of the committed `HEAD`, as for `foundation maintainability --approve` |

Base revision for `gates run`: `gates["gate.findings"].base`, or `SYNTRA_FINDINGS_BASE`. See
[docs/engineering/quality-gates.md](../engineering/quality-gates.md#external-findings-gatefindings).

## Execution runs (experimental)

`run <action>` delivers an approved plan to a host CLI and verifies each step with the gates:

| Action | What it does |
|---|---|
| `create <plan-id>` | Create a run from a saved plan |
| `approve <run-id>`, `approve-step <run-id> <step>` | Approve the plan or a step (interactive terminal; you type the id back) |
| `deliver <run-id> --host claude-code\|codex` | Hand the plan to the host; `--dry-run`, `--timeout <s>`, `--event-command`, and `--isolation restricted [--network deny] [--pass-env a,b]` for the macOS sandbox ([guide](runtime-isolation.md)). Exit code 0 DELIVERED, 1 FAILED (the host reported a failed turn, or stopped with an error code), 2 NOT_VERIFIED or CANCELLED |
| `event`, `verify <run-id> <step>`, `cancel`, `status` | Step reports from the agent, gate verification, cancellation, state |

A run succeeds only when every step was reported as executed and passed its gates. Runs are signed
with a key kept in your configuration directory.

## Reports and isolation

| Command | What it does |
|---|---|
| `report [dir]` | Runs by status and integrity, gate pass rate (verified runs only), durations, tokens per host and per accepted outcome; `--since <date>`, `--json`, `--kpi` for every KPI of [docs/v2/09 §6](../v2/09-testing-and-benchmark-strategy.md), measured or NOT_VERIFIED with the reason |
| `isolation check` | What each isolation profile (`none`, `restricted`, `isolated`) enforces on this machine; exit code 2 when a profile cannot be enforced |

## Project memory and handoff (experimental)

| Command | What it does |
|---|---|
| `memory propose --kind anti-pattern\|decision\|convention --title … --statement … --scope globs --evidence …` | Propose an entry with evidence (`run:`, `commit:`, `file:`, `url:`, `note:`); a decision can add `--alternative …`, `--tradeoff …` (repeatable) and `--supersedes <ids>` |
| `memory approve\|reject\|retire <id> --by "<name>"`, `memory rollback <id> --to <v> --by "<name>"` | A person's decision (interactive terminal; you type the id back) |
| `memory revise`, `list`, `show`, `relevant --files`, `check` | New version, listing, history, what an agent receives, evidence check (exit 1 when broken) |
| `handoff write [--message …]`, `handoff show` | Where work stands for the next session; includes the session journal since the previous handoff |

Memory is advice only: approved, trusted entries go into `spec context` packages. See the
[project memory guide](project-memory.md).

## Coding agent hosts

| Command | What it does |
|---|---|
| `hosts list [--json]` | The capability matrix: per host and capability, native / emulated / UNSUPPORTED and how it is known |
| `hosts show <host> [--json]` | Mechanism, fallback, evidence and source of each capability |
| `hosts check [--host h,…] [--project dir] [--json]` | Host programs on PATH and host files in the project (read-only) |

`spec agents --host` and `design export --agent` take any host of the matrix (`claude-code`, `codex`,
`cursor`, `windsurf`, `copilot`, `gemini-cli`, `opencode`, `cline`); with none named they write the
first four. A host without a rule format is reported as UNSUPPORTED with its fallback (exit 2).
`run deliver` refuses a host without a delivery adapter with UNSUPPORTED and its fallback. See the
[hosts guide](hosts.md).

## Catalog packs (experimental) and explorer

| Command | What it does |
|---|---|
| `pack add <dir \| git+<url>[#ref] \| <registry>:<id>[@v]> --by "<name>" [--grant p] [--digest sha256:…] [--dry-run]` | Fetch, check and, after a person types the pack id, install a pack |
| `pack update <id> --by "<name>" [--from <source>]`, `pack remove <id>` | Update from the recorded source (only when the pack is approved on this machine; otherwise give `--from`), or remove after a person types the id; both are undone by `rollback`, which never restores an approval |
| `pack approve <id> --by "<name>"` | Approve an installed pack on this machine after a person reads its files and types the id |
| `pack list`, `pack verify`, `pack search <registry> [words]` | Installed packs; digest and approval check (exit 1 if either fails); a registry's offer |
| `explore [words] [--kind] [--domain] [--pack]`, `explore show <id>`, `explore profile <id>` | Search the catalog and installed packs; preview an entry; what a profile installs |
| `repo index`, `repo status`, `repo map [--mermaid]`, `repo related <file…> [--depth n]` | Import graph (preview): store the index (the only one that writes), check it is current (exit 1 stale, 2 none), modules and cycles, files around a change. See [repo-intelligence.md](repo-intelligence.md) |

See the [packs guide](packs.md).

## Context intelligence (experimental)

| Command | What it does |
|---|---|
| `context status` | Context providers available here (built-in graph and runtime, Graphify file, context-mode conflict), stored outputs, journal size |
| `context index [--full]` | Store the import and symbol indexes, reading only changed files; `--full` compares with a rebuild (exit 1 if they differ) |
| `context impact <files…> \| --since <ref>` | Dependencies, dependents with distance, tests (imports, then by name), symbol users, decisions, risk, what the graph cannot see |
| `context symbols <name>` | Top-level declarations matching a name |
| `context pack --task "…" [--files] [--query] [--spec <id> <task>] [--role <role>] [--budget bytes] [--include-stale]` | A context pack within a byte budget, with quality, left-out items and how to fetch them |
| `context run [--intent words] [--timeout s] -- <command>` | Run a command, keep its output (redacted), print a summary; exit code passed through |
| `context search <words>`, `context show <id> [--lines a-b]`, `context list`, `context purge --id\|--older-than <days>\|--all` | Search, read, list and remove stored outputs |
| `context note "<text>" [--blocker]`, `context journal [--limit n]` | Record a note or blocker in the session journal; show the last events |

See the [context intelligence guide](context-intelligence.md).

## Engineering foundation (experimental)

| Command | What it does |
|---|---|
| `foundation list [--kind k]`, `foundation search <words>`, `foundation show <id>` | Registry entries: standards, implementations, templates, with license, provenance and evidence |
| `foundation validate` | Schema, references, lifecycle and license checks of the registry (exit 1 on error) |
| `foundation facts`, `foundation select --task "…" [--allow-unverified]` | What was read from the project; entries ranked for a task, with reasons, cautions and rejections |
| `foundation verify [id…] [--kind template] [--record]` | Run implementations' tests, or create a project from each template and run its check (installs from the npm registry); `--record` writes evidence bound to the source digest |
| `foundation adopt <std…>`, `foundation check [std…]` | Record standards in the project lock; run their checks |
| `foundation apply <impl> [--to dir] [--dry-run] [--force]`, `foundation status` | Copy verified code with its standards; drift, upgrades and deprecations |
| `foundation maintainability [--base ref] [--tighten \| --accept --reason "why" [--ref TD-n] \| --approve --base ref --by principal --key ssh-key --reason "why"]` (CI: `--base sha --candidate sha --repository host/owner/name [--trust-root file]`) | Measure TypeScript and JavaScript sources against `.syntra/maintainability.json`: exit 0 when nothing is new or worse, 1 when something is, 2 when not measured. `--base` also fails on baseline growth against that revision without an approval. `--tighten` lowers accepted values that improved; `--accept` records new and worse findings as debt, only with a reason; `--approve` records a person's approval of the exact growth |
| `team list`, `team show <role>`, `team modes` | The 18 roles over the catalog agents; the 8 delivery modes |
| `team plan --mode <m> --task "…"` | Stages, roles, workflows, commands and gates for a task, and each role's foundation |
| `context pack … --role <role>` | Narrow the pack's foundation section to that role |

Gates `gate.foundation-standards`, `gate.foundation-provenance`, `gate.license-compliance` and `gate.maintainability` are opt-in; `gate.maintainability` becomes required once the project keeps `.syntra/maintainability.json` (base revision for `gates run`: `SYNTRA_MAINTAINABILITY_BASE`). The maintainability rules, thresholds and ratchet are in [docs/engineering/quality-gates.md](../engineering/quality-gates.md). See the [engineering foundation guide](engineering-foundation.md).
