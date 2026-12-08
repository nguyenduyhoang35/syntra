# Technical Debt Register

Every group of accepted debt has an entry here, and every entry is used: `tests/architecture/maintainability.test.ts`
checks that each `ref` in `.syntra/maintainability.json` has a heading below and that each heading is referenced
there or in `tests/architecture/dependency-rules.test.ts`.

Counts were recorded when the gate was adopted (2026-12-08) with `npx create-syntra foundation maintainability`
on this repository. Accepted values may only go down (`--tighten`); a group is closed when its count reaches 0
and its heading is removed.

| Id | Debt | Count | Impact | Priority |
|---|---|---|---|---|
| TD-01 | CLI command functions too long or too branchy | 20 | maintainability | High |
| TD-02 | Functions with more than four parameters | 47 | correctness | Medium |
| TD-03 | Long or complex functions outside the CLI | 53 | correctness | High |
| TD-04 | Source files over 500 lines | 3 | maintainability | Medium |
| TD-05 | CLI imports `installer` and `isolation` directly | 2 | maintainability | Medium |
| TD-06 | Functions named `result`, `item`, `value` | 10 | maintainability | Low |
| TD-07 | Long or complex functions in benchmarks and scripts | 2 | workflow | Low |

Impact is what goes wrong if the debt stays: **correctness** (a wrong result is easy to introduce or miss),
**security** (a protection is weaker), **maintainability** (changes take longer or touch more than they should),
**workflow** (development or release steps are slower or less reliable). The first two come first.

## Changing a module that has debt

1. **Look:** run `npx create-syntra foundation maintainability` and read the accepted entries of the files you touch.
2. **Pay it when it is safe:** if the change already touches the function, fix the debt in the same change, with
   characterisation tests first ([refactoring](refactoring.md)), then `--tighten`. Correctness and security debt
   come before the feature work when they are in the code path you change.
3. **Say why not:** if you leave it, say so in the change description (for example: no test can hold the
   behaviour yet, or the fix belongs to another module).
4. **Add none:** a change may not make an accepted value worse or add a new finding. `--accept` is a person's
   decision with a reason, and on a pull request it needs an approval signed by a signer listed in the target
   branch's `.syntra/allowed_signers` ([quality gates](quality-gates.md#baseline-protection)).
5. **Exemptions are not a default:** an exemption says the rule does not apply to this code by design; a finding
   that is merely hard to fix is debt, with an id here.

## TD-01 — CLI command functions

- **Scope:** `src/cli/*-commands.ts` and `src/cli/main.ts`: 15 `cyclomatic-complexity`, 5 `function-length`.
  Largest: `commandMemory` (120 lines), `commandRun` (109 lines), `commandSpecIntel` (99 lines).
- **Paid:** `commandFoundation` and `commandContext` (154 lines, complexity 97) are action maps to named handlers;
  `commandGates` prints its list through a helper; `main` dispatches through a command table (83 lines,
  complexity 39 before).
- **Why it matters:** most user-facing changes land here; a 100-branch function hides which flag does what.
- **Plan:** the pattern of `commandFoundation`, already refactored: an action map to named handlers, each calling
  one app function. One command group per change.
- **Exit:** no CLI function over the default limits.

## TD-02 — Parameter count

- **Scope:** 47 functions with 5–8 positional parameters; 19 in `src/core`, 13 in `src/app`, the rest spread.
- **Why it matters:** positional arguments of the same type are easy to swap silently.
- **Plan:** replace with a named options object when the function is next changed, as done for `gateOutcome`
  (`src/quality/outcome.ts`).
- **Exit:** no function over four parameters.

## TD-03 — Long or complex functions outside the CLI

- **Scope:** 43 `cyclomatic-complexity`, 6 `function-length`, 4 `nesting-depth`, across `src/core` (foundation,
  spec, design, contract, execution), `src/app` and `src/quality`. Largest: `runHost` (137 lines,
  `src/app/runs.ts`), `stepHandler` (73 lines), `routeTask` (67 lines), `buildContextPackage` (complexity 37).
- **Paid:** `runJourney` (179 lines) is split into page signals, page actions and a pure verdict
  (`src/quality/journey-runner.ts`), held by real-browser tests.
- **Why it matters:** these hold the decisions a change is most likely to get wrong.
- **Plan:** refactor with characterisation tests first ([refactoring](refactoring.md)), largest first; `runHost`
  before the rest. Tighten after each.
- **Exit:** no function over the default limits outside tests.

## TD-04 — File length

- **Scope:** `src/app/runs.ts` (624 lines), `src/core/routing/router.ts` (543), `src/app/packs.ts` (527).
- **Plan:** split by responsibility when TD-03 work touches them (`runs.ts` with `runHost`).
- **Exit:** no source file over 500 lines.

## TD-05 — CLI layer boundary

- **Scope:** `src/cli/main.ts → ../installer` (doctor, rollback, uninstall) and `src/cli/run-commands.ts → ../isolation`
  (platform matrix), recorded in `KNOWN_VIOLATIONS` of `tests/architecture/dependency-rules.test.ts`.
- **Why it matters:** the CLI should only parse, render and call use cases; logic in it is untestable without the CLI.
- **Plan:** add app use cases (`app/maintenance.ts` for doctor, rollback and uninstall; a matrix function in
  `app/isolation.ts`) and switch the CLI to them.
- **Exit:** `KNOWN_VIOLATIONS` is empty.

## TD-06 — Generic function names

- **Scope:** 10 functions named `result`, `item` or `value` (`BaseGates.result`, `GenerationContext.result`,
  `CatalogExplorer.item`, …) and a few in tests.
- **Plan:** rename to what they build (e.g. `gateOutcome`) when the file is next changed.
- **Exit:** none left.

## TD-07 — Benchmarks and scripts

- **Scope:** `scripts/import-design-knowledge.cjs` `main` (142 lines), `tests/benchmark/spec-intelligence/measure.ts`
  `measure` (complexity 26).
- **Why it is low:** dev-only, not shipped, rarely changed.
- **Plan:** split when next changed.
- **Exit:** none left.

## Exemptions (not debt)

Directories named `shared`, `common` and `helpers` that are documented modules, each with its reason in
`.syntra/maintainability.json`: `src/shared`, `src/adapters/common`, `tests/helpers`, `tests/unit/shared`.

### Template exemptions

`templates/` (the code `create` copies into new projects) is measured since 2.2.0-preview.2. Measuring it found
30 findings; 10 were fixed (5 `any` in the NestJS starter, the Express `src/utils` directory split into `errors/`
and `logger.ts`, the Expo formatting helpers moved out of `lib/utils.ts`, two test files renamed). The 20 left are
exemptions: the rule does not fit code that is generated into a separate project. They are proposed by the
maintainers and take effect only with the owner's approval of the first baseline.

| Group | Findings | Reason | Impact if wrong | Exit criteria |
|---|---|---|---|---|
| `lib/utils.ts` holding only `cn()` (Next.js, Vite, Expo, shadcn config) | 4 | shadcn/ui and NativeWind generate component code that imports `cn` from this path | maintainability | Remove when the generators no longer use that path |
| `src/common` in the NestJS starter | 1 | NestJS layout convention for decorators, filters and guards | maintainability | Remove if the starter moves to feature folders |
| Placeholder screens shared by the Expo and React Native CLI starters | 6 | Each starter becomes its own project, so the screens cannot share code | maintainability | Remove when the screens differ or one starter is dropped |
| Starter API with no caller in the template (`authenticate`, `authorize`, `getOrSet`, `invalidate`, `spacing`, `fontSize`, `formatDate`, `AntdProvider`, `semanticUISetup`) | 9 | The generated project calls them from its own code | maintainability | Remove each when the template uses it or drops it |

Owner of each group: the repository owner, who accepts or rejects them in the bootstrap approval.

Files:

- `lib/utils.ts`: `templates/frontend-nextjs/src/lib/utils.ts`, `templates/frontend-vite/src/lib/utils.ts`,
  `templates/mobile-expo/src/lib/utils.ts`, `templates/ui-configs/shadcn/lib/utils.ts`.
- `src/common`: `templates/backend-nestjs/src/common`.
- Placeholder screens: `templates/mobile-cli/src/screens/HomeScreen.tsx`, `templates/mobile-cli/src/screens/ProfileScreen.tsx`,
  `templates/mobile-cli/src/screens/SettingsScreen.tsx`, `templates/mobile-expo/src/app/(tabs)/index.tsx`,
  `templates/mobile-expo/src/app/(tabs)/profile.tsx`, `templates/mobile-expo/src/app/(tabs)/settings.tsx`.
- Starter API: `templates/backend/src/middleware/auth.ts`, `templates/backend/src/config/redis.ts`,
  `templates/mobile-expo/src/constants/theme.ts`, `templates/mobile-expo/src/lib/format.ts`,
  `templates/ui-configs/antd/provider.tsx`, `templates/ui-configs/semantic/setup.ts`.

## Excluded from measurement

| Path | Why | Impact | Exit criteria |
|---|---|---|---|
| `benchmarks/suite/fixtures/**` | Starting code each benchmark task asks an agent to change; its defects are the task | workflow | None while the benchmark exists |
| `benchmarks/suite/solutions/**` | Reference answers compared with an agent's result; they must stay as small as the task allows, not as the rules ask | workflow | None while the benchmark exists |
| `benchmarks/suite/hidden/**/mutants/**` | Deliberately wrong implementations the hidden checks must reject | workflow | None while the benchmark exists |
| `tests/fixtures/**` | Inputs to tests, often invalid on purpose | workflow | None |

Everything else under `benchmarks/` (the runtime and the hidden checks), `tests/**/*.cjs` and `templates/**` is measured.
