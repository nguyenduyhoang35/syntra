# Troubleshooting

Start with:

```bash
syntra diagnose          # every check, with what to do
syntra doctor            # the install against its manifest
```

## Installing the package

| Symptom | Cause | Fix |
|---|---|---|
| `npx syntra` runs something else | The npm name `syntra` belongs to an unrelated package | Use `npx create-syntra@preview …`, or install globally and run `syntra` |
| `syntra: command not found` after a global install | npm's global `bin` directory is not on PATH | `npm prefix -g` shows the prefix; add `<prefix>/bin` to PATH (Windows: `<prefix>`) |
| `EACCES` on `npm install -g` | Global prefix owned by root | Use a Node version manager, or `npm config set prefix ~/.npm-global` |
| `diagnose`: node FAIL | Node.js older than 20 | Install Node.js 20 or later |

## `init` / `setup`

| Symptom | Cause | Fix |
|---|---|---|
| `init` stops with "Nothing was written" | A check failed (Node.js, project not writable, interrupted install) | Fix what `diagnose` shows as FAIL, run `init` again |
| `<file>.syntra.new` appeared | You already had that file; Syntra does not overwrite it | Merge what you want from the `.syntra.new` file, then delete it |
| `warning W_COMMAND_SHADOWED: Skill "deploy" …` | Claude Code prefers a skill over a command of the same name | Harmless ([KI-04](../releases/KNOWN-ISSUES.md)) |
| `init` proposes only Claude Code | Neither `claude` nor `codex` is on PATH, so it uses the default | Pass `--adapter codex` or `--adapter claude-code,codex` |
| `diagnose`: `host.claude-code` WARN with the VS Code extension installed | The extension puts no `claude` on PATH ([KI-11](../releases/KNOWN-ISSUES.md)) | Fine for using the extension. Install the CLI for `run deliver` and `smoke:host` |

## `doctor` issues

| Code | Meaning | Fix |
|---|---|---|
| `MISSING` | A managed file was deleted | `syntra update` writes it again; `syntra uninstall` if you meant to remove Syntra |
| `MODIFIED` | You edited a managed file | Nothing: your edit is kept. `update` writes the new version as `<file>.syntra.new` |
| `SECTION_MISSING` / `SECTION_MODIFIED` | The marked section in `CLAUDE.md` / `AGENTS.md` was removed or edited | Keep your text outside the markers; `update` rewrites the section |
| `INVALID_JSON` | A settings file has a syntax error | Fix it (the host cannot read it either) |
| `PENDING_TRANSACTION` | An install was interrupted | `syntra rollback` |
| `INVALID_TRANSACTION` | A journal under `.syntra/transactions` cannot be read | Restore it from git; Syntra never acts on a journal it did not write |

## Rollback and uninstall

| Symptom | Fix |
|---|---|
| "… modified after the transaction …; roll back with force" | Your edit would be lost. Keep it (do nothing), or `--force` to discard it |
| `Nothing to uninstall` | There is no install in this directory: check you are in the project root |
| `.syntra/` is still there after uninstall | On purpose: it holds the backups, journals and your gate runs and specs. Delete it when you no longer need it |

## Gates

| Symptom | Cause | Fix |
|---|---|---|
| `gates run` exits 2 | At least one gate is `NOT_VERIFIED`: the project has no tool for it (linter, coverage) | Add the tool, or configure its command in `.syntra/gates.json`; the gate's message says what is missing |
| `gate.regression-proof`: "set …artifact" | The regression gates need a per-test report | See [the sample's gates.json](../../examples/orders-api/README.md#per-test-reports-for-the-regression-gates) (Node.js 20.11+ for `node --test`). Accepted: JUnit XML, TRX, Jest/Vitest JSON, RSpec JSON, `go test -json`, cargo test output, Dart/Flutter JSON |
| `gate.regression-proof` FAIL "there is no fix to prove" | No change since the base commit | Make the fix on a branch; the base is the commit you started from |
| `gate.regression-proof` FAIL "also pass on the code before the fix" | The new test does not reproduce the bug | Write a test that fails without the fix |

## Commands

| Symptom | Fix |
|---|---|
| `"plan" is experimental and is not part of the Private Beta scope` | Add `--experimental` or set `SYNTRA_EXPERIMENTAL=1` |
| `note: "…" is experimental` on stderr (Technical Preview) | Informational: the command works, and may change |

## Hosts

| Symptom | Fix |
|---|---|
| Codex ignores the installed hooks or config | Trust the project in Codex and approve the hooks with `/hooks` |
| The policy hook asks before `rm -rf` or `git push --force` | Intended: approve if you meant it |
| The policy hook asks: `syntra.command-unchecked: The command could not be checked completely (…)` | Part of the command is only known when it runs, or a script it runs could not be read. Approve if you know what it runs, or write the command out directly |
| `run deliver --isolation restricted` with Claude Code: "Not logged in" | The macOS sandbox hides the stored subscription login ([KI-02](../releases/KNOWN-ISSUES.md)); use an API key with `--pass-env ANTHROPIC_API_KEY`, or deliver without isolation |

## Still stuck

```bash
syntra diagnose --bug-report > report.md
```

The report has no secrets (it is redacted) and your home directory is replaced by `~`. Read it, then
attach it to an issue as described in [Feedback](FEEDBACK.md).
