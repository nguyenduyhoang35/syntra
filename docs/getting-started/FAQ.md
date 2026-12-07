# FAQ

**What is Syntra?**
A command-line tool that sets a project up for Claude Code and Codex: rules, skills, agents, workflows
and a policy hook, recorded in a manifest so it can be checked, updated and undone. It also runs the
project's own tools as quality gates and keeps the evidence.

**Does it replace Claude Code or Codex?**
No. It configures them. The model, the conversation and the edits are the host's.

**Does it send my code anywhere?**
No. No telemetry, and nearly every command works offline. The exceptions, each started by you, are
in [Privacy](../security/PRIVACY.md). Claude Code and Codex themselves send what they read to their
model providers.

**Will it overwrite my `CLAUDE.md`, `AGENTS.md` or settings?**
No. Settings are merged, instructions go between markers, and a file you wrote that Syntra also wants
to write gets a `<file>.syntra.new` next to it. `syntra diff` shows everything first.

**How do I remove it?**
`syntra uninstall` puts every file back as it was before the first setup. See
[Upgrade and rollback](../releases/UPGRADE-ROLLBACK.md).

**Is the policy hook a sandbox?**
No. It checks the commands and edits the agent makes through the host's tools and asks you before
dangerous ones. A program the agent starts runs with your rights. The OS sandbox
(`run deliver --isolation restricted`) is a separate, experimental feature for macOS and Linux. See
the [threat model](../security/THREAT-MODEL.md).

**What is the difference between Technical Preview and Private Beta?**
Same code, different promises. The preview has every command, experimental ones with a notice. The
beta covers the supported commands with acceptance tests and needs `--experimental` for the rest.
See [Technical Preview](../releases/TECHNICAL-PREVIEW.md) and [Private Beta](../releases/PRIVATE-BETA.md).

**Why does `gates run` exit with 2?**
At least one gate could not be checked, usually because the project has no linter or coverage tool.
`NOT_VERIFIED` is never reported as a pass. Add the tool or configure the gate.

**Which hosts are supported?**
Claude Code and Codex. Claude Code's hook and a full planned run were observed on version 2.1.337;
Codex has not been verified with a signed-in run in this release ([KI-06](../releases/KNOWN-ISSUES.md)).
`setup` installs for these two only. Instruction files for Cursor, Windsurf, Copilot, OpenCode and
Cline can be written with `spec agents --host …` (experimental), with no hook.
See [hosts](../guides/hosts.md).

**Which languages and stacks?**
The installer and gates work on any project. Gates detect Node.js, Python, Go, Rust, Maven, Gradle,
.NET, Ruby, PHP, Swift, Dart/Flutter, CMake and Android projects from their files and report `NOT_VERIFIED` for what they
cannot run. The rules and skills are strongest for TypeScript/Node, React and React Native.

**Windows?**
Install, setup, doctor, rollback and gates are tested on Windows in CI. The OS sandbox is not
available on Windows.

**`npx syntra` does something else.**
That npm name belongs to another package. Use `npx create-syntra@preview` or install globally.

**Where do I report a problem?**
[Feedback](FEEDBACK.md).
