# Syntra Technical Preview

Version `2.2.0-preview.3`, npm dist-tag `preview`, published on 2026-12-09 with provenance:
`npm install -g create-syntra@preview --ignore-scripts`. The tarball's SHA-256 and the provenance
checks are in the [release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md#published-220-preview3).

`2.2.0-preview.4` is a release candidate, not published yet. What it adds and what the owner still has to do are in
the [release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md#what-this-candidate-changes-since-220-preview3).

The Technical Preview lets you try everything Syntra has. The core (install, check, update, undo,
quality gates) is the same as in the Private Beta; the other commands are **experimental**: they work
and are tested, but they may change, and each prints a notice when you use it.

## What you can rely on

| You want to | Command | Status |
|---|---|---|
| Check your machine and project before installing | `syntra diagnose` | Supported |
| Install rules, skills, agents, workflows and the policy hook for Claude Code and/or Codex | `syntra init` (or `setup`) | Supported |
| See every change before it is written | `syntra diff` | Supported |
| Check the install, update it, undo the last change, remove everything | `doctor`, `update`, `rollback`, `uninstall` | Supported |
| Run your project's build, tests, lint, coverage and audit and keep the evidence | `syntra gates run` | Supported |
| Prove a bug fix: a test that fails without it, no passing test broken | `gates run --gate gate.regression-proof,gate.no-regression` | Supported |
| Use `/spec`, `/plan`, `/build`, `/test`, `/review` in Claude Code (`$spec`, … in Codex) | installed by `setup` | Supported (content); quality depends on the model |

## Experimental in this channel

`create` (project templates), `spec` (requirement → plan → tasks → verify), `plan`, `explain`,
`impact`, `run` (deliver a plan to a host), `repo`, `context`, `foundation`, `team`, `design`,
`memory`, `handoff`, `pack`. See the [workflow guide](../guides/workflows.md) for what each one does
and how far it has been checked.

## Limits and risks

- **The policy hook is a guard, not a sandbox.** It checks the tool calls the agent makes through
  Claude Code or Codex. A program the agent starts can still do anything your user account can. See
  [Security and privacy](../security/PRIVACY.md) and the [threat model](../security/THREAT-MODEL.md).
- **The OS sandbox (`run deliver --isolation restricted`) does not work with a Claude Code
  subscription login**: inside the sandbox Claude Code cannot read its stored login and reports "Not
  logged in" (observed 2026-12-07). With an API key passed through `--pass-env ANTHROPIC_API_KEY` it
  is expected to work but was not verified.
- **Codex was not run on a signed-in Codex this round.** Its configuration is generated and tested;
  that Codex reads every part of it is per its documentation.
- **Templates** (`create`) are checked to install (without scripts), typecheck, lint, test and build;
  their dependency audit, install scripts and native mobile builds are not run, and the React Native
  CLI starter has no native projects ([KI-07](KNOWN-ISSUES.md)). Treat a new project as a starting
  point to review.
- Agents make mistakes. Gates and regression gates catch what your tests and tools can see, nothing
  more.

The full list with workarounds: [Known issues](KNOWN-ISSUES.md).

## Compatibility

| | Status | Evidence |
|---|---|---|
| macOS 26.2 (arm64), Node 24.21 | Verified for 2.2.0-preview.2 | Full suite; install from the release tarball and the product workflows, including the upgrade from 2.2.0-preview.1 ([release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md)) |
| Linux, Windows, macOS; Node 20, 22, 24 | Tests pass | CI `test` matrix on the candidate ([run](https://github.com/nguyenduyhoang35/syntra/actions/runs/48051463810)) |
| Package install and first run on Linux, macOS and Windows | Verified | CI `package` job, same run |
| Claude Code | Verified for 2.2.0-preview.1 (2.1.337): delivery, events, policy hook. Not on PATH on the machine that built this candidate | `smoke:host` PASS on 2026-12-07; generated configuration covered by tests |
| Codex CLI | Not verified | Configuration generated and tested; no signed-in run ([KI-06](KNOWN-ISSUES.md)) |
| Cursor, Windsurf | Not assessed | No adapter |
| Node 18 or older | Not supported | `diagnose` fails it |

## Feedback

Run `syntra diagnose --bug-report`, paste the output into a new issue, and say what you ran and what
you expected. Details: [Feedback and bug reports](../getting-started/FEEDBACK.md). Security problems
go privately, per [SECURITY.md](../../SECURITY.md).

## Upgrade and rollback

`syntra update` moves an install to the version you run; `syntra rollback` undoes it;
`syntra uninstall` returns the project to its state before the first setup. See
[Upgrade and rollback](UPGRADE-ROLLBACK.md).
