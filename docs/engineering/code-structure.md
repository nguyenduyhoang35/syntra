# Code Structure Standards

## Repository layout

The directory tree and each module's responsibility are in
[docs/v2/06 §2](../v2/06-repository-structure.md#2-structure); the dependency rules are in §3. A test fails when a
directory under `src/` or `src/core/` is missing from §2, so the document cannot drift from the code.

## Layers

```
cli → app → core, registry, quality, installer, adapters, isolation → shared
```

- **cli** parses flags, prompts, renders and sets exit codes. No logic a test would want to call without the CLI.
- **app** holds use cases: it reads files, calls the Core and writes results.
- **core/** is pure and provider-independent: no file access unless it is the module's purpose, no host formats.
- **shared** holds primitives every layer may use and nothing domain-specific.

## Where new code goes

1. A new rule, measurement or decision with no I/O → a `src/core/<concern>/` module with an `index.ts`.
2. Reading the project, writing settings, combining Core modules → `src/app/<use-case>.ts`.
3. A command → `src/cli/<group>-commands.ts`, calling one app function per action.
4. A gate → `src/quality/`, added to `GATES` and dispatched from `GateRunner`.

The CLI imports a Core module only through its `index.ts` (checked).

## Size

| Unit | Limit (default) | Rule |
|---|---|---|
| Function | 60 lines, cyclomatic complexity 15, nesting depth 4, 4 parameters | `function-length`, `cyclomatic-complexity`, `nesting-depth`, `parameter-count` |
| File | 500 lines | `file-length` |
| Test file | 400-line functions, 1,200-line files (override for `tests/**`) | same rules |

A limit is a signal to split by responsibility, not a target. Splitting a function into numbered parts
(`step1`, `step2`) to get under a limit is a shortcut ([anti-shortcut policy](anti-shortcut.md)).

## Dispatch over branching

A command group with many actions uses a map from action to a named handler (`src/cli/foundation-commands.ts`),
not a growing `if`/`switch` in one function.

## Tests mirror sources

`tests/unit/<layer>/<module>.test.ts` covers `src/<layer>/<module>.ts`. Shared test support lives in
`tests/helpers/`, one file per thing it provides (`fs-tree.ts`, `fake-hosts.ts`, `cli-runner.ts`). A helper
copied into a second test file is a `duplicate-function` finding: move it to `tests/helpers/`.
