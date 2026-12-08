# Release acceptance: channels and the criteria for each

Syntra ships from one codebase on three npm dist-tags. The channel is part of the version, so the
package itself knows which promises it makes (`create-syntra --version` prints it).

| Channel | Version | npm dist-tag | Who it is for | Experimental commands |
|---|---|---|---|---|
| Technical Preview | `X.Y.Z-preview.N` | `preview` | People who want to try everything and report what breaks | Run, with a notice on stderr |
| Private Beta | `X.Y.Z-beta.N` | `beta` | Invited teams using it on real projects | Refused unless `--experimental` or `SYNTRA_EXPERIMENTAL=1` |
| Stable | `X.Y.Z` | `latest` | Everyone | As in beta |

`npm run release:check -- --channel <preview|beta|latest>` fails when the channel and the version
disagree, and the publish workflow (`.github/workflows/release.yml`) passes the same channel to
`npm publish --tag`. A preview build cannot reach `beta` or `latest` by a wrong click.

## What "supported" means

The **Private Beta scope** is the set of commands with acceptance tests and package evidence:

| Area | Commands |
|---|---|
| First run | `init`, `diagnose` (`--json`, `--bug-report`) |
| Install lifecycle | `setup`, `diff`, `update`, `doctor`, `rollback`, `uninstall` |
| Evidence | `gates list|run|history`, `report` |
| Read-only information | `hosts`, `isolation check`, `catalog validate`, `explore`, `help`, `version` |

Everything else is **experimental** (`create` and its templates, `plan`, `explain`, `impact`, `run`,
`spec`, `design`, `memory`, `handoff`, `pack`, `repo`, `context`, `foundation`, `team`, `workspace`). They work and
have tests, but their output and options may change, and the beta does not promise them. The list
lives in `src/app/channel.ts`; a test keeps this page and the code in step.

What Syntra installs into a project (rules, skills, agents, slash commands and the policy hook for
Claude Code and Codex) is part of `setup`, so it is in scope for both channels.

## Acceptance criteria

Each criterion names the evidence that proves it. "Local" means the maintainer's machine; "CI" means
the GitHub Actions run of the release commit.

### Technical Preview

| # | Criterion | Evidence |
|---|---|---|
| TP-1 | Unit, integration, e2e, security and golden tests pass | CI `test` jobs on Linux, macOS and Windows, Node 20/22/24 |
| TP-2 | The tarball installs into an empty directory with `--ignore-scripts`, and both bins run | `scripts/verify-package.cjs` (`install-clean`, `bin-*`) |
| TP-3 | The tarball holds the runtime files and no sources, tests, env or key files, and no secret | `verify-package.cjs` (`package-*`) and `release:check` (`package-*`) |
| TP-4 | Quick Start works from the tarball: `init`, `doctor`, `diagnose`, `gates run` on `examples/orders-api` | `verify-package.cjs` (`first-run-*`) |
| TP-5 | Upgrade from the previous release with `update`, `rollback` back to it, `uninstall` back to the project before the first setup | `verify-package.cjs --previous <tgz>` (`upgrade-*`, `uninstall-restores-project`) |
| TP-6 | Experimental commands are labelled as such | `tests/unit/app/channel.test.ts`; notice on stderr |
| TP-7 | No known secret leak; no Critical issue open without a documented mitigation | [KNOWN-ISSUES.md](KNOWN-ISSUES.md) |
| TP-8 | Documentation matches behaviour: commands in Quick Start and First Project are run by tests | `tests/e2e/first-run.test.ts`, `tests/e2e/sample-workflows.test.ts` |
| TP-9 | `release:check -- --channel preview` is READY: gates PASS, owner approvals recorded for the release commit | `releases/<version>.json` and the check output |

### Private Beta

Everything in Technical Preview, measured again on the beta version (a preview PASS does not count),
and:

| # | Criterion | Evidence |
|---|---|---|
| PB-1 | Experimental commands are refused without opt-in | `verify-package.cjs` (`beta-refuses-experimental`, `beta-experimental-opt-in`) |
| PB-2 | The workflows in scope run end to end on a real project: install, gates, regression gates on a bug fix, update, rollback, uninstall | `tests/e2e/sample-workflows.test.ts` (W4), `verify-package.cjs` |
| PB-3 | Each announced host is observed working, not only generated: Claude Code delivery and the policy hook on an installed Claude Code; the same for Codex if Codex is announced | `npm run smoke:host`, the hook probe in [the readiness report](../audits/SYNTRA-TWO-CHANNEL-READINESS.md) |
| PB-4 | No Critical or High issue in the beta scope without a mitigation that is documented and tested | [KNOWN-ISSUES.md](KNOWN-ISSUES.md) |
| PB-5 | An independent security review of the policy hook, installer and isolation has been done and its findings handled | Review record (owner) |
| PB-6 | `main` requires the CI checks before merge; npm publishing goes only through the release workflow (trusted publishing, tokens disallowed) | GitHub and npm settings (owner) |
| PB-7 | A feedback and bug-report path exists and is announced to the invited teams | [FEEDBACK.md](../getting-started/FEEDBACK.md), issue template |
| PB-8 | `release:check -- --channel beta` is READY | `releases/<version>.json` and the check output |

PB-5 and PB-6 are decisions and settings of the owner; Syntra's code cannot meet them by itself.

## How to run the evidence

```bash
npm ci --ignore-scripts
npm run build && npm run typecheck && npm run lint && npm test
node scripts/verify-package.cjs --out ../verify --previous ../create-syntra-<previous>.tgz
npm run release:check -- --channel preview      # or beta
npm run smoke:host -- --host claude-code --model haiku   # uses the account's quota
```

`verify-package.cjs` writes `evidence.md` and one log per command; it never runs a lifecycle script of
an installed package.
