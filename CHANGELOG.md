# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- An entry left out in `.syntra/selection.json` after setup now has its files removed by the next `update`, the
  same way as an entry dropped from the catalog: deleted when unchanged since install, kept with a note when
  edited. `update` used to stop writing them but left them installed and managed, so adding an exclusion to a
  project that was already set up changed nothing.

## [2.2.0-preview.6] - 2026-12-09

### Fixed
- Codex `AGENTS.md` no longer lists pack agents, which Codex does not get (`W_PACK_AGENT_SKIPPED`). The list named
  agents that did not exist on that host and spent the always-loaded budget: a pack with 14 agents took a real Java
  project from 24,457 to 29,145 bytes, over the 24 KiB budget, so `setup` and `update` with Codex failed with
  `E_T0_BUDGET`. Claude Code still lists them.

## [2.2.0-preview.5] - 2026-12-09

### Fixed
- A skill's `SKILL.md` description is its `description` followed by its `triggers`. It used to be `triggers` alone,
  so a pack skill whose triggers were only example requests ("Done yet? Ready to commit?") told the agent nothing
  about what the skill does. Entries whose triggers already contain the description, as every toolkit skill's do,
  are unchanged.
- Projects in a language other than JavaScript or TypeScript get clean-code and testing rules that name no
  JavaScript tool. They used to get "Clean Code — JavaScript Rules" and Jest examples under `tests/unit/`.

## [2.2.0-preview.4] - 2026-12-09

### Fixed
- `.syntra/.gitignore` also excludes `reports/`. A gate that writes a report adds its own ignore file there, but a
  project command that writes first (for example a checker writing SARIF for `gate.findings`, run by hand) left the
  folder unignored, and `git add .syntra` committed the report. The next `setup` or `update` rewrites the file.

## [2.2.0-preview.3] - 2026-12-09

### Added
- `gate.findings` and `gates findings check|baseline|approve`: reads SARIF 2.1.0 reports of any linter, static
  analyser or project checker and fails only on findings that are new or more severe than
  `.syntra/findings-baseline.json`. Fingerprints use the rule, the file and the flagged line's text, so moved or
  re-indented lines are not new. Given a base revision, baseline growth needs a signed approval, as for
  `gate.maintainability`. A missing or invalid report is NOT_VERIFIED.
- `.syntra/selection.json`: a project leaves out toolkit agents, skills, rules or workflows that fit its
  stack but not its team, each with a reason. Setup and update refuse unknown ids, other kinds and empty
  reasons, and list what is left out.
- Gates: Checkstyle declared in a Maven or Gradle build is the lint command (`mvn -q checkstyle:check`,
  `./gradlew checkstyleMain`).
- `gate.regression-proof` with `"select": "changed-tests"` in `gates.json`: for Maven and Gradle, runs only
  the test classes the change adds or modifies (`-Dtest=…` / `--tests …`), on the base and in the working
  tree. No changed test class, a file name that is not a plain class name, or a chained command is
  NOT_VERIFIED. Regression gate evidence records each run's duration.
- `workspace list|setup|diff|update|doctor|rollback [dir]` (experimental): the install lifecycle on every
  git repository one level down, or on those listed in `.syntra/workspace.json`. Each repository keeps
  its own stack, selection, gates, manifest, rollback history and pack approvals; setup asks once for
  all, one failing repository does not stop the others, and the summary lists each with its status.
- `.syntra/policy.json` and a pack manifest's `policy` section add restrictions to the command
  policy: protected branches (guarded like `main`), production hosts, database write commands,
  database clients (writing statements, or statements from a file or a pipe) and secret files. They
  only add rules that ask; the file or pack is refused when it has any other key, so `allow`,
  `exclude`, `disable`, `override` and similar attempts to loosen the policy fail with a message
  instead of being ignored. `pack add` shows the restrictions a pack adds before you confirm.

### Security

- The policy command matcher parses commands as a shell does and follows what they run: wrappers and
  their options (`sudo -u x`, `env -S`, `timeout`, `xargs`, `find -exec` …), `bash -c` with nested
  quoting, `$(…)` and backticks, `eval`, here-documents, pipes into a shell, variables set on the same
  line, `if`/`for`/`while` bodies, scripts run by path or through a shell, `npm|pnpm|yarn|bun run`
  scripts, and git aliases (same line, `-c`, repository, user and system config), abbreviated git
  options (`--har`), option clusters (`-uf`) and push refspecs (`HEAD:main`, `+x`). These commands
  could avoid a matching rule before. Rules and their effects are unchanged; matching only adds.
- A command that cannot be checked completely (a command or script only known at run time, an
  unreadable or oversized script, output of another program piped into a shell, an unclosed quote)
  now asks, with the built-in `syntra.command-unchecked` reason.
- `secretFiles` in `.syntra/policy.json` or a pack's `policy` section also asks before an agent writes or
  edits a matching file with the host's file tools (`Write`, `Edit`, `apply_patch` …). Before, only reading
  one, or naming one in a command, asked.

### Changed
- Stack-aware content: the mobile agent is installed only for Android, iOS, Flutter and React Native
  projects; the frontend, UI/UX and SEO agents only for JavaScript or TypeScript projects (and mobile
  for UI/UX). Guidance for Prisma, TypeORM, NestJS, Express, Fastify, tRPC and React Native is installed
  only for projects that use them, not for every JavaScript project.
- Projects in other languages get SQL and database rules that name no ORM or database product.

### Fixed
- The database rule started with a stray `doc`.
- A maintainability approval or `--accept` whose reason is a template slot left unfilled, such as
  `<what you reviewed and why you accept it>`, is refused like other placeholder reasons.

## [2.2.0-preview.2] - 2026-12-08

Technical Preview, npm dist-tag `preview`, published with provenance. Release report: docs/releases/TECHNICAL-PREVIEW-RELEASE-REPORT.md.

### Security
- Baseline approvals are SSH signatures checked against a trust root the change cannot edit (the base
  revision's `.syntra/allowed_signers`, or the owner's GitHub signing keys for the first baseline); a name
  typed after `--by` no longer approves anything. The required check runs the target branch's code on the
  pull request's git objects (`maintainability.yml`, `pull_request_target`).
- Templates: `bcrypt` replaced by `bcryptjs`. With the documented `npm install --ignore-scripts`, `bcrypt` has no
  native binding, so the NestJS template failed at start-up (`Cannot find module …/bcrypt_lib.node`).
- Templates keep their ignore file as `gitignore` and `create` renames it: npm leaves `.gitignore` out of a
  published package, so a project created from the npm package had none and could commit `.env`.
  `backend-nestjs` had no ignore file at all.

### Added
- `gate.maintainability` and `foundation maintainability [--base ref] [--tighten | --accept --reason "…" --ref … |
  --approve --base ref --by principal --key ssh-key --reason "…"]`: 14 measured rules for TypeScript and JavaScript (function length,
  cyclomatic complexity, nesting depth, parameter count, file length, explicit `any`, swallowed errors,
  unexplained suppressions, TODOs without a reference, generic names, import cycles, duplicated functions,
  weakened tests, unused exports). Findings are compared with an accepted list in `.syntra/maintainability.json`:
  new or worse findings fail; accepted values can only go down; every accepted entry needs a reason of at least
  three words. Given a base revision, growth of the accepted list, looser settings, fewer tests or assertions and
  more excluded sources, changed protected files (workflows, CODEOWNERS, the gate itself) and added signers fail
  unless a signed approval covers that exact growth: an SSH signature (`ssh-keygen -Y`) over the repository, base
  commit, reviewed candidate commit, growth digest, signer, time and reason, verified against the base revision's
  `.syntra/allowed_signers` or, for the first adoption, keys from outside the repository (`--trust-root`; in CI
  the owner's GitHub signing keys). Changes after the approval void it; approvals do not replay across
  repositories or bases. A project that
  keeps the settings file has the gate required by `gates run`. Without the `typescript` package, with a parser
  that fails a known sample, with matching sources missing or a base that cannot be read, the gate reports
  NOT_VERIFIED.
- Policy `project.maintainability-baseline` (default project policy): agents ask the person before
  `foundation maintainability --accept` or `--approve`.
- Workflow `maintainability.yml` (`pull_request_target`): the gate from the target branch measures the pull
  request's commits as git objects (`--candidate`), without installing, building or running anything from the
  pull request. It replaces the `maintainability` job in `ci.yml`, which ran the pull request's own checker.
- `rule.engineering-integrity`, always loaded: readability first, explicit over implicit, comments and docs as
  claims to verify, no weakening a check to pass, and the before/during/after protocol. `wf.build`, `wf.review`,
  `skill.code-review` and `agent.code-reviewer` carry the protocol and an independent-review checklist; team modes
  run the gate in review and refactor stages. A constitution drafted by `spec constitution` gets two more
  principles (P-007 no weakened checks, P-008 maintainability does not get worse); the UI principle, when
  present, moves from P-007 to P-009. Existing constitutions are not changed.
- `docs/engineering/`: constitution, naming, code structure, comments and docs, anti-shortcut policy,
  architecture fitness, quality gates, AI protocol, review checklist, refactoring, technical debt register.

### Changed
- Syntra measures itself with the gate, including `templates/`, `benchmarks/` and the JavaScript test helpers:
  164 findings on `main` before this change in the earlier scope, 162 accepted entries after (138
  accepted debt in seven register groups, 24 exemptions with reasons, 20 of them template code generated into
  separate projects). Benchmark fixtures, reference solutions and deliberate mutants are excluded as test data,
  each with its reason in the register. `tests/architecture/maintainability.test.ts` fails on any
  new or worse finding, on an untightened improvement, and when the register, the rule list or the module tree in
  docs/v2/06 drifts from the code.
- Architecture tests: the CLI may not import `adapters`, `installer` or `isolation` (two existing imports recorded
  as TD-05), uses a Core module only through its index, and there is no runtime import cycle. The debt register
  classes each entry by impact (correctness, security, maintainability, workflow) and names every exemption.
- `context` and `runJourney` split by responsibility (action handlers; page signals, page actions and verdict),
  with characterisation tests written first. Three unused exports removed.
- Adversarial review of the gate: 38 scenarios (55 cases) in `tests/security/maintainability-bypass.test.ts`, report in
  docs/audits/ENGINEERING-INTEGRITY-ADVERSARIAL.md.

### Fixed
- Templates: every script a template declares now runs, and the template CI runs `lint` and `test` as well as
  `typecheck` and `build` (checked by creating each template, installing without
  scripts and running `typecheck`, `lint`, `test` and `build`; see the release report). Added ESLint
  configurations (none existed: `lint` failed in all seven templates, and `next lint` stopped at an interactive
  prompt), starter tests where a `test` script was declared without tests (Express, NestJS, Vite, Expo, React
  Native CLI), the Express `src/utils` directory split into `errors/` and `logger.ts`, `prisma/seed.ts` for `db:seed` (Express, full-stack), and `@vitest/coverage-v8` for
  `test:coverage`. Lint findings fixed in the template code: unused imports, empty interfaces, explicit `any`
  in the NestJS auth module; the NestJS exception filter is now registered. The Expo `app.json` no longer
  names image files the template does not ship.
- `create` tells you to run `npx prisma generate` when the template uses Prisma and you install without
  scripts.
- `context purge --all` was refused by the argument parser ("Option --all goes with --help").
- `create --ui` copied `// @ts-nocheck` into every generated UI component, so the new project never
  type-checked them; the line is gone and the generated files pass the project's strict `tsc`.

## [2.2.0-preview.1] - 2026-12-07

First Technical Preview. The same code is the Private Beta candidate (`2.2.0-beta.1`); see
docs/releases/TECHNICAL-PREVIEW.md and docs/releases/PRIVATE-BETA.md.

### Added
- Release channels: the version's prerelease id names the channel (`-preview.N`, `-beta.N`, none for
  stable) and `--version` prints it. Supported commands run everywhere; experimental commands run in
  the preview with a notice and need `--experimental` or `SYNTRA_EXPERIMENTAL=1` in beta and stable.
  `run event` calls from a delivered run are always let through. `release:check --channel` refuses a
  version of another channel, and the release workflow publishes under the chosen dist-tag.
- `init`: first run in one command: the checks of `diagnose`, the hosts found on PATH, every change,
  confirmation, install, and the next steps for Claude Code and Codex.
- `diagnose [--json] [--bug-report]`: Node.js, OS, project, git, existing host configuration, the
  install, Claude Code and Codex, OS sandbox, each problem with its fix. `--bug-report` prints
  redacted Markdown with the home directory shown as `~`.
- `uninstall`: rolls back every install transaction, newest first; the project is back to its state
  before the first setup; `.syntra/` is kept.
- A `syntra` command name next to `create-syntra`.
- `setup` and `create` end with next steps; `create` asks you to read `package.json` before
  `npm install` and suggests `--ignore-scripts`.
- Foundation entries have one review status (Unreviewed, Reviewed, Verified, Deprecated) in
  `foundation list` and `show`.
- `scripts/verify-package.cjs`: packs the tarball, checks its files, install scripts and secrets,
  installs it into an empty directory without scripts, runs the first-run path on the sample
  project, an upgrade from a previous tarball with rollback and uninstall, and the beta build. A CI
  job runs it on Linux, macOS and Windows.
- `examples/orders-api`, a sample with a known bug, and end-to-end tests of the documented workflows
  on it (understand, spec to evidence, bug fix with regression proof, multi-domain planning).
- Documentation: Quick Start, Installation, First project, Troubleshooting, FAQ, Feedback,
  Workflows, threat model, privacy, release notes per channel, release acceptance criteria, upgrade
  and rollback, known issues.

### Changed
- `run deliver` tells the agent to report events with this package's own CLI and the current Node,
  not `npx create-syntra`, which could download another version.
- Host matrix: the Claude Code policy hook is recorded as verified on a real host (2.1.337).
- The `safety.no-telemetry` policy names the test that enforces it
  (`tests/security/network-boundary.test.ts`) instead of a CI setting that did not exist.

### Fixed
- Under `--isolation restricted` on macOS, Claude Code failed with `EPERM` on `/tmp/claude-<uid>`; it
  now gets a private temporary directory.
- `release:check --channel` checked the approval record against `publishConfig.tag` or `latest`, not
  the channel the release workflow publishes to, so no record for a prerelease could pass. It now
  expects the requested channel.

### Known limitations
- Runtime isolation (`run deliver --isolation restricted`) is a preview: ADR-017 is proposed, not
  accepted by the Product Owner. Claude Code signed in with a subscription cannot log in inside the
  macOS sandbox (KI-02); with network allowed, an isolated agent can still send what it reads (KI-03).
- Security review: the changes since 2.1.1 to the policy hook, runtime isolation and the foundation
  policy are covered by tests but have not been reviewed by a person other than their author.
- Host delivery: verified with Claude Code 2.1.337 on macOS (delivery, events, policy hook). Codex was
  not run signed in this round; its delivery is NOT_VERIFIED (KI-06).
- Evaluation: routing and benchmark figures come from the development set, were not reviewed by a
  second person, and the benchmark has not run on real hosts.
- Install: the tarball install and first run are verified on Linux, macOS and Windows; the upgrade
  from 2.1.1 and `npm install -g` are verified on macOS only.
- Templates (`create`) are checked to install, typecheck and build; their tests, lint, audit and
  native builds are not run (KI-07). Gates report NOT_VERIFIED, never PASS, when a tool is missing
  (KI-08).
- Support: prerelease versions (`-preview.N`, `-beta.N`) have no support window; fixes go into the
  next prerelease or the stable release.
- Approval: one person approves this release for every role, so separation of duties is not met.

The full list with workarounds: docs/releases/KNOWN-ISSUES.md.

### Added
- Context intelligence (preview): `context impact|pack|run|search|show|list|purge|note|journal|index|status|symbols`.
  `context impact` lists the dependents of a change that the static import graph finds, with their
  distance, the tests that reach it through imports (then by name), the files that use its exported names, and the approved decisions for those
  files. It also says what the graph cannot see. `context pack` gathers task, source, graph, decision,
  memory, session and output items within a byte budget. Each item has a quality score and its
  provenance; stale items are left out, contradictions are marked, and each left-out item comes with the
  command that fetches it. `context run -- <command>` keeps large output in an ignored directory, redacted
  and searchable, prints a summary and passes the exit code through. A session journal feeds a new
  `session` section of `handoff write`. Decisions can record `--alternative`, `--tradeoff` and
  `--supersedes`; a superseded entry no longer reaches agents, and entries without these fields sign as
  before. An optional read-only adapter reads `graphify-out/graph.json` (never runs Graphify);
  context-mode is reported as a conflict, not integrated. See docs/guides/context-intelligence.md and
  docs/v2/19-context-intelligence.md (ADR-026, benchmark).
- Catalog packs (preview): `pack add|update|remove|list|verify|search` installs agents, skills, rules,
  workflows, capabilities and domains from a directory, a git repository (exact commit recorded) or a
  registry index (digest checked). The preview names the entries every session will read. A person
  confirms each install and removal at a terminal, and
  agents are asked before they run `pack add|update|approve|remove`. The pack is copied without
  following links before it is checked. Packs may not contain code, links, special files, `.git`,
  control characters (also written as YAML escapes), invisible or direction-changing characters,
  `` !`command` `` or ```` ```! ```` blocks, the toolkit's section marker, tools, profiles or policies.
  They may not ask for more than `fs.read`/`fs.write` without a grant, and their agents must list their
  tools; pack agents are not written for Codex, whose agent files cannot limit tools. An entry that
  would write a file another entry writes is refused (`E_OUTPUT_COLLISION`), and so is one that takes a
  toolkit name (`E_PACK_NAME_TAKEN`). The digest is locked in `.syntra/packs.lock.json`. Each
  install is also approved on this machine with a key that is not in the project, so a lock and pack
  copied in by someone else are not used until a person runs `pack approve`, and `pack update` does not
  take the source or grants of an unapproved lock. Every setup checks both. `rollback` undoes pack
  changes but never restores an approval. See docs/guides/packs.md.
- Repository intelligence (preview): `repo index|status|map|related` builds the import graph of
  JavaScript/TypeScript, Python, Go, Java and Kotlin sources. The index lives in an ignored file, and later
  runs read only the files that changed. It shows modules, their dependencies and cycles, and the files a
  change reaches. `impact` lists the files that import a change, and `spec context` carries the files one
  import away from a task. See docs/guides/repo-intelligence.md.
- `explore`: search the catalog and installed packs, preview an entry, and see what a profile installs
  before setup.
- Host capability matrix (preview): `hosts list|show|check` gives, for Claude Code, Codex, Cursor,
  Windsurf, GitHub Copilot, Gemini CLI, OpenCode and Cline, what the toolkit supports (native,
  emulated or UNSUPPORTED with a fallback) and how each claim is known (observed on the host, generated
  and tested, or documentation only). Only Claude Code is verified end to end. See docs/guides/hosts.md.
- `spec agents --host` and `design export --agent` also write rules for GitHub Copilot
  (`.github/instructions/`), OpenCode (`.opencode/skills/`) and Cline (`.clinerules/`) when named; Gemini
  CLI is reported as UNSUPPORTED with its fallback. The default four hosts get the same bytes as before.
- `gate.contract-compat` (preview): compares each OpenAPI, JSON Schema or GraphQL contract (named by a
  locked spec or in `gates.json`) with its version at the base commit, and fails on a change that can
  break an existing client. Intended breaking changes are accepted by a person in `gates.json`; protobuf
  contracts are NOT_VERIFIED.
- `gate.runtime-journey` (preview): runs the journeys in `.syntra/journeys/` in headless Chrome
  (DevTools protocol over a pipe). It can start the project's server, and fails on a failed step, a
  console error, an uncaught exception or a failed request, with screenshots as evidence. See
  docs/guides/runtime-verification.md.
- Project memory (preview): `memory propose|approve|reject|retire|revise|rollback|list|show|relevant|check`.
  Anti-patterns, decisions and conventions with evidence. Confidence is derived from verified evidence
  (signed runs, existing commits). Approval needs a person at a terminal who gives their name. History
  is append-only, decisions are signed, and only approved, trusted entries reach an agent, as advice
  in the spec context package. See docs/guides/project-memory.md.
- `handoff write|show`: where work stands (spec tasks and notes, recent runs, changed files, memory,
  next steps), written to `.syntra/handoff/`.
- Runtime isolation on Linux: profile `restricted` through bubblewrap (`linux-bubblewrap` provider),
  with a live probe that refuses when bwrap is missing or user namespaces are blocked. Verified on one
  kernel (6.8 aarch64); see docs/v2/12 §1b for the differences from macOS.
- Benchmark reports give, per arm, the test pass rate, the regression rate (the fixture's own tests,
  now recorded on their own in each trial) and the share of trials a person must settle, each with
  its count and what it is out of. Not measured shows as `n/a`, not 0.

### Security
- Release gate (breaking for maintainers): `release:check`, and so `npm publish`, no longer accepts
  the ticked sign-off list of earlier releases. Each version needs its own approval record,
  `releases/<version>.json`, which names the release candidate commit, the `CI` run on it and one
  approval per required item (who, role, when, what was checked). The record is refused for another
  version or dist-tag, for a candidate that changed or is not in the history, for a missing, duplicate,
  placeholder, backdated or future-dated approval, and when the CI run read from GitHub is not a
  successful `push` run of the candidate with every job green. The CHANGELOG section must have notes,
  and the working tree must be clean. The report (`release-check/v2`) keeps gates, approvals and the
  historical sign-off apart. See docs/v2/13-release-checklist.md §2.
- Release gate, closed bypasses: the approval record is read from the release commit, so a record that
  is only on disk (even with untracked files hidden from `git status`) does not count. An approval
  under another item's role, by a role name instead of a person (`Maintainer`, `me`) or at a time that
  is not a real date (`2026-02-30`) is refused. A file renamed to the record path counts as deleted.
  The CI run must come from `.github/workflows/ci.yml` of this repository; another workflow named `CI`
  does not count. New gates: every published file outside `dist/` must be tracked in git, and
  `package-lock.json` must name the package version. One person may approve for several roles only
  when the record says so in `singleApproverNote`; the report then shows separation of duties as
  `NOT_MET`. See docs/v2/13-release-checklist.md §2 and §3.
- Publish workflow `.github/workflows/release.yml` (manual, from `main`, environment `npm-release`):
  installs without scripts, runs `release:check`, then `npm publish --provenance`. It is the path npm
  trusted publishing can be bound to; it publishes nothing until the owner configures npm
  (docs/v2/13 §3). A test keeps every workflow's actions pinned to a commit, the token read-only by
  default, no stored secrets, and the OIDC token in the release workflow only.
- Runtime isolation: an isolated agent receives only its own host's model settings (`ANTHROPIC_*`,
  `CLAUDE_*` for Claude Code; `OPENAI_*`, `CODEX_*` for Codex). Before, both hosts received both.
- License policy: SPDX expressions are now parsed by `spdx-expression-parse` instead of a regular
  expression that dropped parentheses. `(MIT OR AGPL-3.0-only) AND Elastic-2.0` was classified
  permissive and allowed; it is now source-available and denied. OR takes the least restrictive
  branch, AND the most restrictive one, and a linking exception (`WITH Classpath-exception-2.0`)
  turns strong copyleft into a case for review. Invalid expressions, `LicenseRef-…` and `CC-BY-4.0`
  are unknown and need a person.
- **Behaviour change:** the policy hook fails closed. An action it cannot check is blocked (deny on
  Claude Code, exit 2 on Codex) with rule `syntra.policy-hook-error`. This covers a payload that is
  not JSON or lacks the fields the policy reads, and a missing, empty or malformed `policies.json`.
  Before, it exited 1 and the host let the action run. The error text no longer quotes the payload.
- Under `--isolation restricted` the agent can no longer write git hooks, `.git/config`,
  `.claude/settings*.json`, `.claude/hooks`, `.codex/config.toml`, `.codex/hooks*` or `.mcp.json`.
  Git and the hosts run these later outside the sandbox, so writing them was a way out. On Linux,
  bubblewrap protects only the ones that exist when the run starts.
- Engineering Foundation: `foundation validate` (and the loader) refuse `security: reviewed`
  without reviewer, date and notes, `known-issues` without notes, and `quality: verified` on an
  implementation or template without a PASS for its current files.
- The policy hook resolves `..` and follows links inside the project before it matches path rules,
  so `src/../.syntra/gates.json` or a link to `.git/hooks` no longer slips past them.
- Claude Code `NotebookEdit` now goes through the policy hook, so notebook cells are checked for
  secrets and protected paths like other writes. Generated `.claude/settings.json` and hook files
  change accordingly.
- The policy hook now also checks the command run by `create-syntra context run -- <command>`
  (with `npx`, `npx -y` or `node`), so offloading output does not hide a command from a policy. Generated
  hook files change accordingly.
- `setup`, `update` and `rollback` refuse, before any write, paths and links that lead outside the project
  or into `.git`; run, gate and report artifacts follow the same rule. A rollback journal is checked as a
  whole before it is used. Links that stay inside the project keep working.
- Those writes, deletes and restores also hold up when another process that can write in the project
  replaces a directory or a file with a link while the toolkit runs: each operation enters the project
  directory by directory, checks where it really is, and then acts on the last name only. A file is
  never written through a link at its name, and the installer no longer reads named pipes.
- A file the toolkit replaces keeps its permissions, so a private file merged by `setup` stays private,
  and a file with more than one hard link (its other name may be outside the project) is refused
  instead of being read and copied.
- The bundled policy asks before an agent runs `rollback` or writes host configuration
  (`.claude/settings*.json`, `.claude/hooks/`, `.codex/config.toml`, `.codex/hooks*`, `.mcp.json`,
  `.git/hooks/`, `.git/config`), so an agent cannot change the hooks or settings that check it.
- CLI output and errors replace control characters with `?`, and the schema validator quotes unknown
  property names, so a crafted lock, index or argument cannot send terminal escapes.

### Added
- Spec intelligence (opt-in, [doc 18](docs/v2/18-spec-intelligence.md)), built on Spec Core. Specs
  may state NFRs, scope, assumptions, decisions, risks, contracts and UI facets.
  - `spec analyze` scores readiness and finds vague, contradictory or misclassified requirements,
    unconfirmed assumptions, APIs without a contract and risky tasks without a rollback.
  - It also prints waves, the critical path, work packages and nine roles mapped to catalog agents.
  - The lock is `spec-lock/v2`; v1 locks are still read.
- Three workflows (`spec workflow greenfield|brownfield|change`), with `spec constitution`,
  `spec discover`, `spec baseline`, `spec impact` and `spec change propose|review|apply|verify|archive`.
  Change deltas are bound to the base digest, and archiving requires a fresh verification.
- Per-task context packages within a byte budget (`spec context`), task checkpoints and
  `spec resume` with stale-context detection.
- Four new gates:
  - `gate.spec-quality`;
  - `gate.spec-contracts`;
  - `gate.spec-tasks`;
  - `gate.spec-change`, which checks change locks against an authority copy.

  None of them is in a profile.
- `spec agents` writes one instruction body for Claude Code, Codex, Cursor and Windsurf. A digest
  marker shows when a file is outdated or was edited by hand.
- A deterministic before/after benchmark of 8 scenarios (`tests/benchmark/spec-intelligence`).
- Regression gates ([docs/v2/17](docs/v2/17-regression-gates.md)), comparing the working tree with
  the base commit it starts from, run in a temporary git worktree:
  - `gate.no-regression`: FAIL when a test that passed on the base now fails, is skipped or no
    longer runs (each one named; deliberate removals go in `allow`);
  - `gate.regression-proof`: PASS only when a test fails on the base code with the new tests and
    passes with the change;
  - `gate.coverage-no-drop`: FAIL when a coverage metric drops more than 0.5 points.
- Per-test report readers: JUnit XML, TRX, Jest/Vitest JSON, RSpec JSON, `go test -json`,
  `cargo test` output, Dart/Flutter JSON; default report commands for every supported stack.
- Design engineering (preview, [guide](docs/guides/design-engineering.md)), not part of 2.1.2:
  - knowledge base imported from ui-ux-pro-max-skill (MIT, `b37ebc7`) with file and row for every
    record, searchable with `design search`; domain (legal/government, dashboard, e-commerce…) and
    platform (web, iOS, Android, desktop) guidance with sources;
  - `gate.design-slop`: 22 rules on the source code; P0–P2 fail, P3 is advice; exceptions are marked
    on the line and stay in the evidence;
  - `gate.design-render` measures rendered contrast, text and target sizes, labels, alt text and
    heading order, and compares screenshots with a baseline a person approves (`design baseline`);
  - `design init --stack` writes Tailwind, shadcn, Ant Design or React Native themes from the tokens;
    `design extract` and `init --from-existing` keep a project's existing colours and fonts;
  - `design critique` scores only what the gates measured; any P0–P2 finding is FAIL;
  - `design export` writes the same design instructions for Claude Code, Codex, Cursor and Windsurf.
- `THIRD_PARTY_NOTICES.md` in the package.

### Changed
- The benchmark compares two arms, A (Syntra permissions and policy hook only) and C (Syntra default
  profile); the +10 pp hypothesis is C vs A. A full plan is 216 trials.
- `setup` warns `W_EXISTING_PERMISSIONS` (was `W_V1_PERMISSIONS`, 1.x projects only) for every
  project whose `.claude/settings.json` keeps allow rules; it still never deletes them.
- The ten agents that were aliases (backend, code-reviewer, copywriter-seo, frontend, mobile,
  project-manager, qa, systems-architect, test-engineer, ui-ux-designer) are plain agents: they now get
  least-privilege `tools` and `disallowedTools` like the others, where they had no tool limits. Their
  instructions are unchanged. The catalog lists 19 agents.
- `update` on a project without an installation says "No Syntra installation".
- **Renamed to Syntra** (ADR-030). The npm package and CLI are `create-syntra`, the project
  directory is `.syntra/`, managed sections are marked `syntra:begin`/`syntra:end`, hooks live in
  `.claude/hooks/syntra/` and `.codex/hooks/syntra/`, environment variables start with `SYNTRA_`,
  contracts are `urn:syntra:…` and entries use `catalog.syntra/v1`, `foundation.syntra/v1` and
  `pack.syntra/v1`. Projects installed by an earlier 2.x build are not migrated: roll back with that
  build, then run `setup` again. The repository is `nguyenduyhoang35/syntra`.
- The install journal also records deleted files, with a backup, so `rollback` restores them.
- Commands piped into a reader that stops early (`| head`) exit quietly instead of printing an EPIPE error.
- `run deliver --host` with a known host that has no delivery adapter now says UNSUPPORTED and what to
  do instead, rather than "Unknown host".
- `npm run build` empties `dist/` first, `npm pack` and `npm publish` build first, and `release:check`
  fails when a published `dist/` file has no source in `src/` (or a source module is not published), so
  output of an earlier build cannot be published.
- `run deliver`: a host that reports a failed turn, or stops with an error code or a signal, is now
  `FAILED` with exit code 1 (it was `DELIVERED` with 0, or `NOT_VERIFIED`). A run the host gave no word on
  stays open and can be delivered again.
- `help` and `version` without dashes print the help and the version instead of creating a project with
  that name; `create help` still creates one.
- Projects with a language other than JavaScript and TypeScript get neutral text for `/build`, `/test`,
  `/debug`, `/review`, `/plan`, `/simplify`, `/deploy`, the deploy skill, and the backend, frontend, mobile,
  QA, security-auditor and systems-architect agents: they use the project's own stack, commands and gates
  instead of npm, Prisma or React. JavaScript-only projects keep the JavaScript text word for word.
- Projects without JavaScript or TypeScript no longer get the React, React Native, Prisma, Node and NestJS
  skills, nor the JavaScript `code-style`, `project-structure` and `tech-stack` rules: framework signals
  were ignored, so these went to every project. JavaScript and TypeScript projects and empty directories
  get exactly what they got before. `update` does not delete files installed earlier; remove them by hand.
- `--help` lists only the everyday commands (create, setup, diff, update, doctor, rollback, gates);
  planning, execution runs, reports, isolation and catalog are grouped under `--help --all` (also
  shown by `<command> --help`). No command or option changed.
- `profile.strict` requires the three regression gates. A strict project whose tests cannot be
  compared with the base (no base branch, no per-test report) now gets NOT_VERIFIED instead of PASS,
  with the setting to add in the reason.
- `/fix-issue` is rewritten: trace to the root cause, failing test first, sweep for the same defect,
  measure impact, explain blocked actions to the user, prove with the regression gates. `/debug`
  points to the same gates. Generated files change for these two workflows only.

### Deprecated
- `tool.mcp-slack`: its npm package is no longer supported and the official server needs an OAuth app
  registered by each workspace.

### Removed
- Everything left from the 1.x product (ADR-031): the pinned 1.x baseline and benchmark arm B, the
  characterization and 1.x tests, the detection of 1.x projects, the agent alias field (`aliasOf`), the
  `.claude/`, `.agents/` and `templates/.claude`/`templates/.agents` folders, `AGENTS.md`, `examples/`,
  `Makefile`, `.env.example`, `scripts/compile-skills.js`, `scripts/create-project.js`,
  `scripts/init.sh`, the migration guide and the design documents 01, 02, 03, 07 and 14.
- `benchmark-report` no longer has `v1Commit`; arms are `A` and `C`, and the only pair is `C-A`.

### Fixed
- Documentation and the honesty rule told users to run a command under an npm name the project
  does not own, so it would have downloaded and run someone else's code. They now say
  `npx create-syntra …`. Do not run `npx syntra`: that name also belongs to an unrelated package.
- Packs from git or a registry: the fetched files no longer depend on the user's git line-ending settings
  (`core.autocrlf`, on by default in Git for Windows). Such a setting turned LF into CRLF, so a correct
  pack failed the digest its registry published.
- `spec context`: a package that had to drop a `memory` item to fit its budget did not match its own
  schema (`spec-context.schema.json` listed `memory` among items but not among dropped items).
- Browser gates: a browser that exits at start (for example Chromium whose sandbox cannot start under
  AppArmor on Ubuntu 23.10+) no longer crashes the CLI with an uncaught pipe error. The gate is
  NOT_VERIFIED and says why; the toolkit still never runs Chrome without its sandbox.
- `gate.design-render`: its timeout (2 minutes by default) now bounds the whole gate. It used to apply to
  each of the six browser launches per page, so one page could hold the gate for 12 minutes. When the time
  is used up, the pages and widths not rendered are named and the gate is NOT_VERIFIED.
- A fresh install no longer fails its own `gate.security-scan`: two examples in the installed content are
  reworded, and the scan no longer takes an ordinary word after "Basic" for credentials (HTTP Basic
  credentials, the base64 of `user:password`, are still reported).
- Gates recognise `bun.lock` (and `npm-shrinkwrap.json`) like project detection does, so Bun projects are
  tested with `bun run`, not `npm run`.
- `update` deletes the host files of a catalog entry that no longer exists (a removed pack, for
  example). A file someone edited since install is kept and reported as a conflict.
- `rollback` undid the wrong transaction when two were made in the same second; journals are now ordered
  by time and then by their counter.
- The instructions file (`CLAUDE.md`, `AGENTS.md`) lists each workflow and agent description on one
  line, so a multi-line description cannot start new Markdown in it.
- `doctor` reports a broken transaction journal (`INVALID_TRANSACTION`) instead of crashing, and
  `rollback` restores the permissions a file had.
- MCP servers: nine entries named npm packages that were never published (Playwright, Vercel, Linear,
  Cloudflare, Stripe, Resend, Browserbase, Firecrawl, Exa) and GitHub and Railway used packages their
  publishers dropped. They now use the publisher's package, CLI or hosted server. Supabase and Upstash
  used options those servers do not have: set `SUPABASE_ACCESS_TOKEN`, `UPSTASH_EMAIL` and
  `UPSTASH_API_KEY` instead. Vercel, Linear, Cloudflare, Stripe and Browserbase now sign in with OAuth.
- Codex: MCP credentials were written as a literal `${NAME}`, which Codex does not expand; they are now
  passed with `env_vars` / `bearer_token_env_var`, and remote servers use only fields Codex accepts.

## [2.1.1] - 2026-11-26

Re-release. 2.0.0-alpha.0, 2.0.0 and 2.1.0 were removed from npm on 2026-11-25 (21:44 UTC), and npm
never allows a removed version number again; 2.1.1 carries the content of 2.1.0 and the changes
below.

### Changed
- The README is rewritten around what users need (quick start, supported languages, everyday
  commands, current limitations); the full command reference moves to
  [docs/guides/cli-reference.md](docs/guides/cli-reference.md).
- The repository moved to `nguyenduyhoang35/syntra`; `package.json` links point there.
- The CLI help no longer calls V2 a preview.

## [2.1.0] - 2026-11-25

Language packs and gates for every common stack ([docs/v2/16](docs/v2/16-language-packs.md)). No
breaking change: Node projects get the same configuration as with 2.0.0.

Known limitations: the audit tools' result sentences (Go, Python, Rust, Ruby, PHP, .NET) follow
their documentation and were not verified against installed tools; a mismatch gives NOT_VERIFIED,
never a false PASS. No benchmark per language has run yet, so no effectiveness claim is made. The
2.0.0 limitations still apply (release notes, docs/v2/14, deleted by ADR-031).

### Added
- Gates for every stack ([docs/v2/16 §4](docs/v2/16-language-packs.md)): the dependency audit runs
  govulncheck, pip-audit, cargo-audit, bundler-audit, composer audit or `dotnet list package
  --vulnerable` (read fail-closed), and the coverage gates read LCOV, Cobertura, JaCoCo, Go
  coverprofile, llvm-cov JSON and SimpleCov reports, with a default command per stack. Detection
  reports the coverage tools a project declares (pytest-cov, JaCoCo, coverlet, SimpleCov).
- The safety policy asks before publishing in every ecosystem (cargo, gem, twine, Poetry, uv, NuGet,
  CocoaPods, pub, Maven, Gradle, Swift registry, Bun, Deno) and before `docker push`/`podman push`.
- Language packs, wave 1 ([docs/v2/16](docs/v2/16-language-packs.md)): rules for Go, Java, Kotlin,
  C#, Rust, PHP and Ruby, and build-resolution skills for Go, JVM (Maven and Gradle), .NET, Rust, PHP,
  Ruby and Python. They are path-scoped, so they add nothing to the always-loaded context.
- `setup` installs only the language packs of the languages it detects (a Go service no longer gets
  the Node build skill); a directory with no detected language still gets everything.
- Gates run the tools a project declares: RSpec or Minitest and RuboCop (Ruby), PHPUnit or Pest and
  PHPStan (PHP), Ruff and mypy (Python), `dotnet format` (.NET), `cargo check` (Rust). Detection now
  reports linters, and the test runners of Ruby, PHP and Rust.
- Language packs, wave 2: rules for Swift, Android, Dart and Flutter, C++ and C; build skills for
  Swift, Android, Flutter and C/C++. Installation follows stacks (language or platform), so the Android
  pack goes to Android apps only. Detection of native Android and iOS apps, Swift packages, Dart
  packages and CMake projects; gates for SwiftPM, Flutter, Dart, CMake/CTest and Android Lint.

## [2.0.0] - 2026-11-25

First stable V2 release, on the npm dist-tag `latest`; the content is that of 2.0.0-alpha.0. 1.x gets
security fixes until 2027-05-25 (OQ-08). The known limitations of the
release notes (docs/v2/14, deleted by ADR-031) still apply: Codex is partly verified, no
V1-vs-V2 benchmark has run, `--isolation restricted` is a macOS preview (ADR-017 proposed), and the
routing figures come from a development set.

## [2.0.0-alpha.0] - 2026-11-25

First V2 pre-release, on the npm dist-tag `next`. Design:
[docs/v2](docs/v2/README.md). Release notes: docs/v2/14 (deleted by ADR-031).

### Added
- `npm run smoke:host -- --host claude-code|codex`: a bounded smoke test of plan delivery on an
  installed host CLI, through the product's own path in a new Git project; PASS only when step events
  reach a run with VERIFIED integrity that is not reported as succeeded without gates.
- `npm run bench -- --dry-run` prints the trial plan without starting a host (324 trials, order
  digest, worst-case time); `--tasks` runs a calibration subset.
- [docs/v2/15](docs/v2/15-eval-benchmark-review.md): first independent review of the evaluation set
  and the benchmark, with the checklist for the human second reviewer.
- `update [dir]` (docs/v2/07 §4.4): updates a V2 installation to this version's catalog with the
  adapters and profile recorded in the manifest, after showing whether the catalog changed. Migration
  paths A to D are now verified on fixtures (B, C, D in `tests/e2e/migration-paths.test.ts`). `update`
  is reserved as a first argument.
- Benchmark task suite (W2.2-03): 36 tasks in `benchmarks/suite/` in the distribution of docs/v2/09 §5.3,
  over four dependency-free fixtures (Node API and web UI, mobile data layer, Python ETL, product
  documents), with hidden checks (mutants for testing tasks; structural checks plus a rubric for
  documents) and a reference solution per task. A test runs the real oracle on every task: the
  fixture is rejected and the solution accepted. Development set: second review and held-out tasks
  pending.
- Evaluation framework (W2.2-02): `npm run bench -- --model <id>` runs a benchmark suite
  (`benchmark-task` YAML) across arms A (V2 permissions only), B (pinned V1) and C (V2) for n
  repetitions in seeded order, judges each trial (data loss outside the task scope, secrets and
  security checks, hidden tests; rubric tasks NOT_VERIFIED), and writes a `benchmark-report` with
  95% bootstrap intervals, paired comparisons, the veto rule and validity (≥ 30 tasks, n ≥ 3).
  Tested against a host test double only; the task suite is W2.2-03.
- Release readiness (W2.2-08): `npm run release:check` runs 13 measured gates (build, typecheck, lint,
  tests with coverage, catalog, evaluation regressions, `npm audit`, CLI version, published file
  list, secrets in published files, documentation links, tested Node range, CHANGELOG entry) and
  reads the sign-off list in [docs/v2/13](docs/v2/13-release-checklist.md); READY needs both.
  `prepublishOnly` now runs it, so `npm publish` stops unless the release is READY.
- KPI report (W2.2-07): `report --kpi [--since date] [--json]` (`kpi-report` schema) reports every KPI of
  docs/v2/09 §6 with definition, source, sample size and status. Measured: task acceptance rate,
  regression rate over gate history, median completion time, human intervention, tokens per accepted
  task, tool calls (now counted from the host stream, each id once); estimated: cost per accepted task
  (host figure). NOT_VERIFIED with the reason: test pass rate, security findings, installation
  reliability. The C-vs-B hypotheses stay NOT_VERIFIED until the benchmark runs.
- Regression detection on the evaluation set (W2.2-06): `benchmarks/eval/baseline.json` records every
  case's checks and metrics; `npm run eval:regressions` reports REGRESSED (a passing check now fails,
  or a metric got worse; sensitive-impact regressions are a veto), STALE (the set changed) or PASS,
  and runs in CI; `npm run eval:baseline` records the baseline again. Seeded faults in the classifier
  and router are detected on exactly the cases they break. Benchmark-run regression rate waits for
  W2.2-02 and W2.2-03.
- Token usage per accepted outcome (W2.2-04): `run deliver` reads the token usage each host prints
  in its own stream (Claude Code: the session total of its result message; Codex: per turn) and
  keeps it as a `host-usage` file signed with the transcript; `report` adds tokens per host and per
  accepted outcome (SUCCEEDED run), only from signed usage files, and gives no per-outcome figure
  while any delivery is unproved. Money is never computed: only Claude Code's own `total_cost_usd`,
  labelled estimated. Real host streams are not yet verified (no CLI installed here).
- Execution reports (W2.2-05): `gate-report` and `execution-report` JSON Schemas; every gate
  report is checked against its records before it is stored (an inconsistent PASS becomes
  NOT_VERIFIED); `report [--since date] [--json]` aggregates execution runs and gate history from
  local artifacts, read-only, with measured figures only.
- Runtime Isolation (W2.2-09, ADR-017 proposed): `isolation check` and `run deliver --isolation
  none|restricted|isolated --network allow|deny --pass-env names`. On macOS, `restricted` runs the host
  in a Seatbelt kernel sandbox (key, credentials, home and temporary directories closed; workspace
  only; `.syntra/` read-only; no signals to other processes; optional network deny-all);
  step events go through a host-side inbox signed by the orchestrator; every descendant is killed at
  the end of the run. `isolated` (separate OS user), Linux and Windows are refused with the reason;
  nothing falls back to a weaker profile. Security tests: docs/v2/12.
- Versioned catalog (`catalog/`) validated by JSON Schemas: 12 capability domains, 123
  capabilities, 9 canonical agents, V1 rules, skills, agents and commands migrated unchanged, three
  profiles from the V1 tiers, MCP servers as opt-in tools, and a mandatory safety policy.
- Native adapters for **Claude Code** and **Codex** (`AGENTS.md`, `.agents/skills`, `.codex/`).
- Policy hook for both hosts: asks before destructive commands and blocks writing credentials in
  known token formats.
- Safe installer: dry-run, unified diff, conflict strategies, journaled atomic apply with backups,
  automatic rollback on failure, `rollback`, `doctor`, and `.syntra/manifest.json`.
- Commands `setup`, `diff`, `doctor`, `rollback` and `catalog validate`, plus `--adapter`, `--profile`,
  `--strategy` and `--enable-tool`.
- Project detection for JavaScript/TypeScript, Python, Java/Kotlin, Go, .NET, Rust, Ruby, PHP,
  Flutter, native mobile, CI providers and monorepo workspaces.
- `plan` and `explain` (V2.1 preview): a deterministic task classifier and hybrid router that
  propose domains, agents, skills, gates and an estimated cost, with an explanation record.
  Manual selections only narrow the plan; conflicts are reported. Routing is measured on a
  140-task development set with `npm run eval:routing`.
- `impact` (V2.1 preview): Project Intelligence and Impact Analysis. Changed files (given, uncommitted
  or since a git ref) are mapped to modules, areas, capabilities, risk, related tests and CODEOWNERS
  owners. `plan --files`, `--changed` and `--since` use the result: risk follows touched areas,
  path-scoped rules load only for matching files, and steps are ordered by execution phase with
  dependencies.
- `gates list|run|history` (V2.2 preview): Quality Gate Engine with 14 gates over 11 categories,
  each with an explicit support status. PASS needs executed evidence; missing commands, missing
  tools, timeouts, cancellation, stale coverage and skipped required gates are NOT_VERIFIED. Evidence
  logs are redacted and checksummed; records, reports and history stay in git-ignored folders.
  Exit codes: 0 PASS, 1 FAIL, 2 NOT_VERIFIED.
- `run` (V2.1 preview, ADR-009): canonical execution plans with immutable approved revisions, an
  event log, step states, dependency and approval enforcement, gate-based step verification,
  reconciliation, and plan delivery to `claude` / `codex` (not yet verified against a real host).
- Impact-based reviews (ADR-014): payment, credential and personal-data work gets a mandatory
  specialist review with a recorded reason; words in unrelated contexts (design tokens, token usage,
  fixtures, UI copy, docs) no longer trigger one. Policy rule `project.run-approval` makes an agent
  ask before approving or cancelling a run.
- Development checks: `npm run lint` (ESLint 9 + typescript-eslint, type-aware, zero warnings) and
  `npm run test:coverage` (V8, 80% minimum for statements, branches, functions and lines), both in
  CI. `gate.coverage-80` / `-95` 1.1.0 now check all four metrics, not only lines.
- Run integrity (ADR-016): approvals, events and recorded evidence are signed with a per-project key
  kept outside the project; unsigned or changed events, replaced evidence and truncated logs are
  reported as `INTEGRITY_VIOLATION` and rule out SUCCEEDED; agents are denied the key directory
  (shell, writes, Claude Code `Read`/`Grep`/`Glob`). Threat model in `docs/v2/11`. Not a boundary
  against code the agent runs under the same OS account.
- `run deliver`: `--timeout`, cancellation with Ctrl-C (the host process tree is stopped),
  `--event-command`, the redacted host transcript kept as signed evidence of the run. Tested with a
  fake host; real Claude Code and Codex CLIs are not verified yet (W2.0-15).
- `run approve` and `run approve-step` need an interactive terminal and the id typed back.
- Planned: Runtime Isolation (W2.2-09), the boundary ADR-016 does not provide.
- Installer and policy branch coverage enforced at 95% (98.84% and 96.88%).
- Early step events (ADR-015): host work on a step whose dependencies the host finished is accepted
  before the orchestrator verified them; earlier events are kept, replayed in log order and flagged
  `DEPENDENCY_ORDER_VIOLATION`; gates run only after the dependencies succeeded; a pending approval is
  never lost and keeps the run from SUCCEEDED. `run-result` rules version 2 (`deferred`,
  `approval.pending`); `run status` reports what changed when an old log is replayed.
- Runtime state protection: mandatory policy rules deny agent writes to `.syntra/**` (file
  tools, Codex patches and shell writes) and ask before other shell access; policies can now match
  written paths (`match.paths`). A gate never passes on a command that checks nothing. A guard, not
  a security boundary against code the agent runs under the same account.
- `run-result` JSON Schema: `run status` validates the final report and never reports an invalid
  result as SUCCEEDED. SUCCEEDED needs both the outcome (gates) and execution evidence (host step
  reports); gates passing without execution reports give OUTCOME_VERIFIED.
- Test suite (unit, contract, golden, installer, end-to-end, V1 characterization) and CI on Linux,
  macOS and Windows with Node 20, 22 and 24.

### Changed
- Node.js 20 or later is required (`engines.node >=20.0.0`, was `>=18.0.0`): Node 18 is past upstream
  end of life and was never tested; CI tests 20, 22 and 24 (OQ-07, decided by the maintainer).
- The package no longer ships `templates/.claude` and `templates/.agents` (unused by V2; removed in
  2.0 by docs/v2/07 §5): 76 fewer published files. They stay in the repository for the V1
  scripts deprecated until 2.1.
- `bin/cli.js` is a launcher for the TypeScript CLI in `dist/`; the package now ships `dist/` and
  `catalog/`.
- The AI configuration is generated from the bundled catalog instead of being downloaded from GitHub
  at create time.
- `.claude/settings.json` no longer contains an `allow` list; destructive commands are `ask`.
- `.claude/CLAUDE.md` is a generated managed section.
- Rules load by scope: five always, language and area rules by file path, four on demand.
- Unknown options are errors; `create`, `setup`, `diff`, `doctor`, `rollback` and `catalog` are
  reserved as first arguments.

### Fixed
- Codex (checked on the installed 0.172.0 without an account): each connection retry notice was
  counted as a run failure signal; npm-installed hosts could not start under `--isolation restricted`
  (the launcher could not read its own package); "basic authentication" in an error message was
  redacted as a credential.
- Benchmark: a change that broke the fixture's own behaviour, or deleted its tests, could be
  ACCEPTED (the fixture's tests now run after the hidden checks, and deleting a test file is data
  loss); Codex trials ran outside a Git repository; a trial where the host failed counted as the
  configuration's result (the run is now invalid for claims); processes left by the agent kept
  running while the workspace was judged; the user's own host configuration and different permission
  states leaked into the arms.
- Benchmark checks could be defeated by the code they judge (it ran inside the check process: an
  exit at load passed). Checks now run from a directory outside the workspace, the code under test
  runs in its own process, and on macOS neither the host nor that process can read the checks or
  the reference solutions (Seatbelt). Security regression checks (`auth-required`, dangerous calls)
  now feed the security veto; three checks no longer reject correct work written another way; the
  report records what a run needs to be reproduced; intervals no longer depend on `--arms` order.
- Claude Code token usage was undercounted: per-message usage in its stream carries the output
  count from the start of each message (found with the installed CLI 2.1.332: 23 output tokens per
  message against 321 in the session total). Usage now comes from the result message's
  `modelUsage`, which also counts auxiliary model calls; per-message usage is only the fallback when
  the host stops early, and is labelled possibly incomplete.
- Plan delivery to Claude Code reported no step progress in its default permission mode: the agent's
  `run event` command was denied (found with the installed CLI 2.1.332). Delivery now allows that
  one command for the run (`--allowedTools "Bash(<event command> *)"`) and nothing else; the same
  command chained with another, another run's id, and any other command stay denied, and the user's
  `deny` rules still win. Editing files still needs the user's own permissions.
- The delivery prompt gave the plan path relative to the project without naming the project: on a
  real Claude Code run the model resolved it against the CLI directory in the event command and read
  the wrong file. The prompt now states the project root, which is the host's working directory.
- Stored host transcripts are valid JSON again: redaction ran on the raw text of each stream line and
  left unbalanced quotes and braces. JSON lines are now redacted field by field with the same rules
  (every key and string, plus any value under a sensitive key name such as `token` or `api_key`);
  other lines are redacted as text, as before.
- `run deliver` cancelled with Ctrl-C could exit 1 after a 10-second wait instead of recording
  RUN_CANCELLED: stopping the host's process tree also killed the agent's in-flight `run event`,
  which left the run lock behind (taken over only after 30 seconds). The lock now records its owner
  process and is taken over at once when that process no longer exists.
- `-f/--framework`, `--db` and `-T/--tier` were ignored.
- `--version` printed 1.5.1; help used the wrong command name.
- Generated `settings.json` contained the maintainer's machine paths.
- Hooks never received their input, and the secret scan never blocked.
- A failed git commit left a half-created project.
- Build resolver agents had no frontmatter and were never loaded.
- README counts and unmeasured performance claims (counts are now generated from the catalog).

### Deprecated
- `scripts/init.sh`, `scripts/create-project.js`, `make init` and `make copy` (removal planned for
  2.1).

## Version Guidelines

### When to bump versions

| Change Type | Version Bump | Example |
|-------------|--------------|---------|
| Breaking rule changes | Major (X.0.0) | Changing required test coverage from 80% to 90% |
| New rules/agents/commands | Minor (0.X.0) | Adding a new `/audit` command |
| Bug fixes, typos, clarifications | Patch (0.0.X) | Fixing a typo in documentation |

### How to document changes

```markdown
## [X.Y.Z] - YYYY-MM-DD

### Added
- New features or rules

### Changed
- Updates to existing rules (document old → new)

### Deprecated
- Rules that will be removed in future versions

### Removed
- Rules or features that were removed

### Fixed
- Bug fixes or corrections
```
