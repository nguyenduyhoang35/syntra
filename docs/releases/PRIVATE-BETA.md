# Syntra Private Beta

Planned version `2.2.0-beta.1`, npm dist-tag `beta`. **Not open yet**: the beta starts when every
criterion in [Release acceptance](RELEASE-ACCEPTANCE.md#private-beta) is met. The current status is in
the [readiness report](../audits/SYNTRA-TWO-CHANNEL-READINESS.md).

The Private Beta is for invited teams that use Syntra on real projects. It promises less than the
Technical Preview shows, and keeps those promises: a small scope with acceptance tests, package
evidence and an observed host behind it.

## Scope

**In scope (supported):**

- `init`, `diagnose`: first run and self-diagnosis, with how to fix each problem;
- `setup`, `diff`, `update`, `doctor`, `rollback`, `uninstall`: installing and maintaining the
  configuration for Claude Code and Codex, reversibly;
- `gates run|list|history`, `report`: quality gates with evidence, including the regression gates for
  bug fixes;
- what `setup` installs: rules, skills, agents, the `/spec` `/plan` `/build` `/test` `/review`
  workflows and the policy hook;
- read-only commands: `hosts`, `isolation check`, `catalog validate`, `explore`.

**Out of scope (experimental):** every other command. In a beta build they refuse to run unless you
add `--experimental` or set `SYNTRA_EXPERIMENTAL=1`; support requests for them are welcome but not
promised an answer.

**Hosts:** Claude Code is in scope (delivery and the policy hook observed on Claude Code 2.1.337).
Codex is in scope only once a signed-in Codex run is recorded (PB-3); until then a beta announcement
must say "Codex: configuration generated, not observed".

## Before you join

- A git repository for the project, committed, so every change Syntra makes is reviewable.
- Node.js 20 or later; macOS, Linux or Windows.
- Claude Code (or Codex) installed and signed in.
- Read [Known issues](KNOWN-ISSUES.md) and the [threat model](../security/THREAT-MODEL.md):
  the policy hook is a guard, not a sandbox.

## Operating it

| Task | How |
|---|---|
| Install | [Quick Start](../getting-started/QUICK-START.md) with `@beta` |
| Check health | `syntra doctor`; `syntra diagnose` for the machine and the hosts |
| Update to a new beta | `syntra update` in each project after installing the new package |
| Undo | `syntra rollback` (last change) or `syntra uninstall` (everything) |
| Report a problem | `syntra diagnose --bug-report`, then [Feedback](../getting-started/FEEDBACK.md) |

## What the beta does not promise

- That the agent's work is correct: the gates check what your build, tests and linters can check.
- Isolation of the agent from your machine: see the threat model.
- Stability of experimental commands, their files under `.syntra/`, or their output format.
- Templates (`create`) as production-ready projects.
