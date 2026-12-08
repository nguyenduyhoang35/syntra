<div align="center">

# Syntra

### Engineering rules, skills and agents for Claude Code and Codex, installed natively and reversibly

[![CI](https://github.com/nguyenduyhoang35/syntra/actions/workflows/ci.yml/badge.svg)](https://github.com/nguyenduyhoang35/syntra/actions/workflows/ci.yml)
[![Templates](https://github.com/nguyenduyhoang35/syntra/actions/workflows/templates.yml/badge.svg)](https://github.com/nguyenduyhoang35/syntra/actions/workflows/templates.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-20%20%7C%2022%20%7C%2024-339933?logo=node.js&logoColor=white)](https://nodejs.org)

**English** | **[Tiếng Việt](README.vi.md)**

</div>

Syntra gives your coding agent the rules, skills, agents and workflows of an experienced engineering
team, for the languages your project actually uses, and puts guard rails around what the agent may
do. It writes each host's native configuration (`.claude/` for Claude Code; `AGENTS.md`, `.agents/`
and `.codex/` for Codex) and manages it like a dependency: every change is reviewable, updatable and
reversible.

## Why Syntra

- **Native for both hosts.** One versioned catalog becomes Claude Code rules, skills, agents and
  slash commands, and Codex `AGENTS.md`, skills, agents and configuration.
- **Only what your project needs.** It detects your stack and installs the matching language packs.
  Language rules load only when the agent touches those files, so the always-loaded context stays
  small.
- **Safe to install.** Every change is shown as a diff first and backed up; `rollback` restores the
  previous state byte for byte. Files you edited are never overwritten: the new version is written
  next to yours.
- **Guard rails.** A policy hook checks the shell commands and file edits the agent makes through
  the host's tools. Destructive commands (`rm -rf`, `git push --force`, `DROP TABLE`) and publishing
  (`npm publish`, `cargo publish`, `docker push`, …) need your approval; writing a known credential
  format is blocked. An action the hook cannot check is blocked, not let through.
- **Evidence, not claims.** Quality gates run your project's own build, tests, linters, coverage and
  dependency audit, and record the result. Anything they cannot check is reported as
  `NOT_VERIFIED`, never as a pass.
- **Fixes that stay fixed.** Regression gates compare your work with the branch it started from: no
  passing test may fail, be skipped or disappear, a fix must come with a test that fails without it,
  and coverage must not drop.

## Install

Syntra ships in two channels from one codebase: the **Technical Preview** (`preview`, every command,
experimental ones marked) and the **Private Beta** (`beta`, a smaller supported scope). The Technical
Preview is on npm under the `preview` tag; the Private Beta is not published yet. Node.js 20 or later.

```bash
npm install -g create-syntra@preview --ignore-scripts   # or a tarball: npm install -g ./create-syntra-<version>.tgz --ignore-scripts
syntra --version                                        # create-syntra 2.2.0-preview.2 (preview channel)
```

From source:

```bash
git clone https://github.com/nguyenduyhoang35/syntra.git && cd syntra
npm ci --ignore-scripts && npm run build
alias syntra="node $PWD/bin/cli.js"
```

Then, in your project:

```bash
syntra diagnose          # Node.js, git, Claude Code / Codex, existing configuration; each problem with a fix
syntra init              # proposes hosts, shows every change, asks, installs
```

The package installs two names for the same program, `syntra` and `create-syntra`. Do not run
`npx syntra`: that npm name belongs to an unrelated package.

Open the project in Claude Code or Codex. For Codex, trust the project and approve its hooks with
`/hooks`: Codex loads project configuration only in trusted projects.

**Start here:** [Quick Start](docs/getting-started/QUICK-START.md) ·
[Your first project](docs/getting-started/FIRST-PROJECT.md) (a sample with a real bug to fix).

## Commands

Supported (Private Beta scope, with acceptance tests):

| Command | What it does |
|---|---|
| `init [dir]` | First run: checks, proposes hosts, shows every change, installs after you confirm |
| `diagnose [dir]` | Checks the machine and the project, with a fix for each problem (`--bug-report`: redacted text for an issue) |
| `setup [dir]` | Install the configuration (asks first; `--yes` applies, `--dry-run` only plans) |
| `diff [dir]` | Show every change as a diff; writes nothing |
| `update [dir]` | Move to this version's catalog; your edits are kept |
| `doctor [dir]` | Check an installation against its manifest |
| `rollback [dir]` | Undo the last install or update |
| `uninstall [dir]` | Undo every install: the project as it was before the first setup |
| `gates list\|run\|history [dir]` | Run the project's own build, tests, lint, coverage and audits as gates, with evidence |
| `report`, `hosts`, `isolation check`, `catalog`, `explore` | Read-only reports |

Everything else (`create`, `plan`, `run`, `spec`, `repo`, `impact`, `context`, `foundation`,
`pack`, …) is **experimental**: it runs in the Technical Preview with a notice, and needs
`--experimental` in the Private Beta. `--help --all` lists them, and the
[CLI reference](docs/guides/cli-reference.md) has every option.

## Supported languages

| Stack | Guidance installed | Gates it can run |
|---|---|---|
| TypeScript / JavaScript | TypeScript rules; Node, React, React Native and Prisma skills | `package.json` scripts, coverage (Istanbul), `npm audit` |
| Python | Python rules, build skill | pytest, Ruff, mypy, coverage (pytest-cov), pip-audit |
| Go | Go rules, build skill | `go build`, `go test`, `go vet`, coverage, govulncheck |
| Java, Kotlin | Java and Kotlin rules, JVM build skill | Maven or Gradle build and tests, ktlint or detekt, JaCoCo |
| Android | Android rules, build skill | Gradle, Android Lint |
| C# / .NET | C# rules, .NET build skill | `dotnet build`/`test`/`format`, coverlet, vulnerable packages |
| Rust | Rust rules, build skill | `cargo build`/`test`/`clippy`/`check`, cargo-llvm-cov, cargo-audit |
| PHP | PHP rules, build skill | PHPUnit or Pest, PHPStan, coverage, `composer audit` |
| Ruby | Ruby rules, build skill | RSpec or Minitest, RuboCop, SimpleCov, bundler-audit |
| Swift | Swift rules, build skill | `swift build`/`test`, SwiftLint, coverage |
| Dart / Flutter | Dart and Flutter rules, build skill | `flutter test`/`analyze` (or `dart`), coverage |
| C / C++ | C and C++ rules, build skill | CMake and CTest |

Gates run only the tools your project declares: there is no RuboCop gate unless the project uses
RuboCop. Every project also gets the shared guidance (architecture, API design, testing, security,
Git workflow, code review) and agents for planning, implementation, review and security.

## What gets installed

| | Claude Code | Codex |
|---|---|---|
| Instructions | managed section in `.claude/CLAUDE.md` | managed section in `AGENTS.md` (kept under a 24 KiB budget) |
| Rules | `.claude/rules/` (language rules are path-scoped) | in `AGENTS.md`; scoped rules become skills |
| Skills | `.claude/skills/` | `.agents/skills/` |
| Agents | `.claude/agents/` | `.codex/agents/*.toml` |
| Workflows | `/spec`, `/plan`, `/build`, `/test`, `/review`, … | skills invoked as `$spec`, `$plan`, … |
| Safety | `ask`/`deny` permissions and the policy hook in `.claude/settings.json` | policy hook in `.codex/hooks.json`; `workspace-write` sandbox with `on-request` approvals |
| MCP servers | `.mcp.json`, only those you enable | `[mcp_servers]` in `.codex/config.toml`, only those you enable |

Everything written is recorded in `.syntra/manifest.json` (commit it). Backups and
transaction journals stay local in `.syntra/`.

## Catalog

All configuration comes from `catalog/`: YAML entries checked against JSON Schemas and organised into
capability domains, from product and design to security, DevOps and data.

<!-- catalog-summary:begin (generated by `npm run docs:summary`; do not edit) -->
| Catalog | Count |
|---|---|
| Domains | 12 |
| Capabilities | 123 |
| Agents | 19 (9 with capabilities the router can pick, 10 with instructions only) |
| Skills | 25 |
| Rules | 30 (7 always-scoped, 19 path-scoped, 4 capability-scoped) |
| Workflows | 9 |
| Profiles | 3 |
| Tools | 16 MCP servers (opt-in) + 1 other |
| Policies | 2 (16 rules) |
| Adapters | claude-code, codex |
<!-- catalog-summary:end -->

## Status and known limitations

What is verified, and what is not yet. The full list is in
[Known issues](docs/releases/KNOWN-ISSUES.md); the evidence in the
[readiness report](docs/audits/SYNTRA-TWO-CHANNEL-READINESS.md).

- **Install and first run** are checked from the packed tarball on Linux, macOS and Windows in CI
  (`scripts/verify-package.cjs`). **Upgrade, rollback and uninstall** from the tarballs (2.1.1 →
  2.2.0-preview.1 → back to 2.1.1 → project byte-identical) were checked on macOS.
- **Claude Code** 2.1.337: the policy hook denied writes to `.syntra/` through Write and Bash, and a
  planned run was delivered end to end (2026-12-07). **Codex** has no signed-in run recorded in this
  release ([KI-06](docs/releases/KNOWN-ISSUES.md)).
- **Guard rails are not a sandbox.** The policy hook checks the agent's tool calls; a program the
  agent starts runs with your rights ([threat model](docs/security/THREAT-MODEL.md)).
- **Runtime isolation** (`run deliver --isolation restricted`) is experimental and PARTIAL: same OS
  account; macOS and Linux with bubblewrap; not Windows. Claude Code with a subscription login cannot
  sign in inside the macOS sandbox ([KI-02](docs/releases/KNOWN-ISSUES.md)).
- **No telemetry.** Network use is limited to the cases in [Privacy](docs/security/PRIVACY.md).
- **No effectiveness claims yet.** The benchmark that compares agents with and without this
  configuration has not been run on real hosts.
- **Templates** are created, installed without scripts, typechecked and built in CI; their own tests,
  lint and audit are not run.
- **Gate defaults** follow each tool's documentation and are tested with fixtures. A result the gate
  cannot read gives `NOT_VERIFIED`, never a false pass.
- **Existing projects** keep their `.claude/settings.json` allow rules (including broad ones such as
  `Bash(rm *)`); `setup` warns about them but does not delete your configuration.

## Documentation

Getting started: [Quick Start](docs/getting-started/QUICK-START.md) ·
[Installation](docs/getting-started/INSTALLATION.md) ·
[Your first project](docs/getting-started/FIRST-PROJECT.md) ·
[Troubleshooting](docs/getting-started/TROUBLESHOOTING.md) · [FAQ](docs/getting-started/FAQ.md) ·
[Feedback](docs/getting-started/FEEDBACK.md)

Using it: [Workflows](docs/guides/workflows.md) · [Claude Code and Codex](docs/guides/hosts.md) ·
[CLI reference](docs/guides/cli-reference.md) ·
[Engineering foundation](docs/guides/engineering-foundation.md) ·
[Runtime isolation](docs/guides/runtime-isolation.md) ·
[Language packs and gates](docs/v2/16-language-packs.md) · [Regression gates](docs/v2/17-regression-gates.md)

Releases: [Technical Preview](docs/releases/TECHNICAL-PREVIEW.md) ·
[Private Beta](docs/releases/PRIVATE-BETA.md) · [Release acceptance](docs/releases/RELEASE-ACCEPTANCE.md) ·
[Upgrade, rollback, uninstall](docs/releases/UPGRADE-ROLLBACK.md) ·
[Known issues](docs/releases/KNOWN-ISSUES.md) · [Changelog](CHANGELOG.md)

Security: [Threat model](docs/security/THREAT-MODEL.md) · [Privacy](docs/security/PRIVACY.md) ·
[SECURITY.md](SECURITY.md)

Design: [design documents](docs/v2/README.md): architecture, decisions, roadmap and status

## Development

```bash
npm ci
npm run typecheck
npm run lint              # type-aware ESLint, zero warnings
npm test                  # unit, contract, golden, installer, security and end-to-end tests
npm run test:coverage     # fails below 80% on any metric
npm run catalog:validate  # also prints the always-loaded context per profile
npm run docs:summary      # refresh the catalog table in both READMEs
```

CI runs on Linux and Windows with Node 20, 22 and 24, and on macOS with Node 20 and 24. To
contribute, see [CONTRIBUTING.md](CONTRIBUTING.md): work on a `feature/*` or `fix/*` branch with
conventional commits, add tests, and keep `npm test` and `npm run catalog:validate` green.

## License

[MIT](LICENSE)
