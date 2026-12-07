# Syntra Technical Preview

Version `2.2.0-preview.1`, npm dist-tag `preview`. **Not published yet**: until the owner publishes
it, install it from the tarball you were given (see [Quick Start](../getting-started/QUICK-START.md)).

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
- **Templates** (`create`) are checked by CI to install (without scripts), typecheck and build. Their
  tests, lint and dependency audit are not run; treat a new project as a starting point to review.
- Agents make mistakes. Gates and regression gates catch what your tests and tools can see, nothing
  more.

The full list with workarounds: [Known issues](KNOWN-ISSUES.md).

## Compatibility

| | Status | Evidence |
|---|---|---|
| macOS (arm64), Node 24 | Verified | Full suite, package verification, Claude Code 2.1.337 on this machine |
| Linux, Windows, macOS; Node 20, 22, 24 | Tests pass | CI `test` matrix on this release ([run](https://github.com/nguyenduyhoang35/syntra/actions/runs/47770227921)) |
| Package install and first run on Linux, macOS and Windows | Verified | CI `package` job, same run. Upgrade from the previous release: macOS only |
| Claude Code | Verified (2.1.337): delivery, events, policy hook | `smoke:host` PASS; hook probe |
| Codex CLI | Not verified this round | Earlier partial run (delivery, events) |
| Node 18 or older | Not supported | `diagnose` fails it |

## Feedback

Run `syntra diagnose --bug-report`, paste the output into a new issue, and say what you ran and what
you expected. Details: [Feedback and bug reports](../getting-started/FEEDBACK.md). Security problems
go privately, per [SECURITY.md](../../SECURITY.md).

## Upgrade and rollback

`syntra update` moves an install to the version you run; `syntra rollback` undoes it;
`syntra uninstall` returns the project to its state before the first setup. See
[Upgrade and rollback](UPGRADE-ROLLBACK.md).
