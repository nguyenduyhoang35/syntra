# Feedback

## A bug

1. Run `syntra diagnose --bug-report > report.md` in the project where it happened.
2. Read `report.md`. Secrets are redacted and your home directory is shown as `~`, but project
   names and paths are kept: remove what you do not want to share.
3. Open an issue with the **Bug report** template on
   [github.com/nguyenduyhoang35/syntra](https://github.com/nguyenduyhoang35/syntra/issues) and paste
   the report, the command you ran, what you expected and what happened.

Private Beta testers: say so in the issue title (`[beta]`), so it is triaged against the beta
acceptance criteria.

## A security problem

Not in a public issue. Follow [SECURITY.md](../../SECURITY.md).

## What is most useful in this release

- Did `init` → first Claude Code or Codex session → `gates run` work without help? Where did you stop?
- Codex users: does the policy hook ask before `rm -rf` or `git push --force` after you approve the
  hooks with `/hooks`? ([KI-06](../releases/KNOWN-ISSUES.md))
- A workflow that sent the agent the wrong way, with the task text.
- Any message that did not tell you what to do next.

## What Syntra does not collect

Nothing is sent automatically, and there is no telemetry to turn on. Feedback reaches the maintainer
only when you send it.
