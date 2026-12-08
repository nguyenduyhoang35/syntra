# Architecture Fitness Rules

Architecture rules that a test checks on every run. A rule that only lives in a document drifts; these do not.

| Rule | Test | On failure |
|---|---|---|
| Layers import only what docs/v2/06 §3 allows | `tests/architecture/dependency-rules.test.ts` | Names the file and the forbidden import |
| Recorded layer violations only shrink | same file, `KNOWN_VIOLATIONS` | A fixed violation must be removed from the list |
| Adapters do not import each other | same file | Names the adapter pair |
| The Core does not mention host file formats (`.claude/`, `AGENTS.md`, `config.toml`, …) | same file | Names the file |
| The CLI uses a Core module only through its `index.ts` | same file | Names the import |
| No runtime import cycle between source files (type-only imports excluded) | same file, using `analyzeSources` | Names the files in the cycle |
| Syntra passes its own `gate.maintainability` | `tests/architecture/maintainability.test.ts` | Lists new and worsened findings |
| Every accepted debt group has a register entry, and every register entry is used | same file | Names the missing id |
| Every `src/` and `src/core/` directory is described in docs/v2/06 §2 | same file | Names the directory |

## Recorded violations

`KNOWN_VIOLATIONS` in the dependency test holds the imports that still break a rule, each with a register id.
Today that is TD-05: the CLI calls `installer` (doctor, rollback, uninstall) and `isolation` (platform matrix)
directly instead of through an app use case.

## Adding a rule

1. Write the test first and run it against `main`.
2. If it fails on existing code, fix the code or record each violation with a register id, so the list can
   only shrink.
3. Add the rule to the table above.
