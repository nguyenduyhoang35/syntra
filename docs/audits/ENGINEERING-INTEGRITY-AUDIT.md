# Engineering Integrity Audit

| Field | Value |
|---|---|
| Date | 2026-12-08 |
| Scope | `bin/`, `src/`, `tests/`, `scripts/`, `foundations/source/` (TypeScript and JavaScript, 414 files on this branch) |
| Baseline | `main` at `77f33f9` |
| Method | This branch's `gate.maintainability` analyzer (14 rules), run on both trees with the same settings (`.syntra/maintainability.json` without its accepted list) |
| Standards | [docs/engineering/](../engineering/README.md) |
| Adversarial review | [ENGINEERING-INTEGRITY-ADVERSARIAL.md](ENGINEERING-INTEGRITY-ADVERSARIAL.md) |

## Result

| Rule | `main` | This branch | Change |
|---|---:|---:|---:|
| `cyclomatic-complexity` | 64 | 61 | −3 |
| `parameter-count` | 50 | 47 | −3 |
| `generic-name` | 17 | 14 | −3 |
| `function-length` | 16 | 13 | −3 |
| `duplicate-function` | 7 | 0 | −7 |
| `unused-export` | 3 | 0 | −3 |
| `nesting-depth` | 4 | 4 | 0 |
| `file-length` | 3 | 3 | 0 |
| `explicit-any`, `swallowed-error`, `unexplained-suppression`, `untracked-todo`, `import-cycle`, `weakened-test` | 0 | 0 | 0 |
| **Total** | **164** | **142** | **−22** |

| Tests (files matching `tests`) | `main` | This branch |
|---|---:|---:|
| Test cases | 1294 | 1369 |
| Assertions | 3639 | 3775 |

The 142 remaining are accepted: 138 as debt in seven [register](../engineering/tech-debt-register.md) groups
(TD-01–TD-04, TD-06, TD-07, each with a reason and an impact class), and 4 directory-name exemptions with reasons.
No finding in this branch is new or worse than `main`: code added for the gate was measured during the work and
fixed where it went over a limit, not accepted. Against `main`, which has no settings file, the whole accepted
list and the settings are baseline growth; the gate on a pull request passes only after the owner approves it.

## What improved, with evidence

| Before | After | Where |
|---|---|---|
| `commandFoundation`: 115 lines, cyclomatic complexity 76 | Action map to named handlers, one per action; no finding | `src/cli/foundation-commands.ts` |
| `commandContext`: 154 lines, complexity 97 | Action map to twelve handlers, impact and pack printing split out; characterisation tests added for `purge`, `journal` and usage first | `src/cli/context-commands.ts` |
| `runJourney`: 179 lines, inner `perform` complexity 20 | Page signals (`PageSignals`), page actions (`JourneyPage`), step loop and a pure verdict (`judgeJourney`); a real-browser test for select, clear and uncaught errors added first | `src/quality/journey-runner.ts` |
| `context purge --all` refused by the argument parser ("goes with --help"), though documented | Accepted; regression test | `src/cli/args.ts` |
| Three exports nothing used (`entryLocation`, `analysisWarnings`, `PROVENANCES`) | Deleted | `src/app/foundation.ts`, `src/app/spec-intel.ts`, `src/core/context-intel/model.ts` |
| `GateRunner.run`: complexity 26 | 24; file-reading gates dispatched by `fileGate` | `src/quality/engine.ts` |
| Three local `result(…)` helpers with 5–6 positional parameters and a generic name | One `gateOutcome({ … })` taking named fields; 38 call sites converted | `src/quality/outcome.ts`, `runtime-gates.ts`, `spec-gates.ts`, `spec-design-gates.ts` |
| Seven copied test helpers | One each in `tests/helpers/`; a git test repository helper shared by the runtime and bypass tests | `fake-hosts.ts`, `process-alive.ts`, `cli-runner.ts`, `git-repository.ts` |
| CLI imported `adapters/common/host-matrix` directly | Through `app/hosts` | `src/cli/hosts-commands.ts`, `spec-commands.ts`, `spec-intel-commands.ts` |
| docs/v2/06 §2 did not match `src/` | Tree matches `src/`; a test keeps it so | `docs/v2/06-repository-structure.md` |

## What is now enforced

| Check | Test or gate | Fails when |
|---|---|---|
| Syntra passes its own maintainability gate | `tests/architecture/maintainability.test.ts` | Any new or worsened finding |
| The accepted list stays tight | same | A finding improved and `--tighten` was not run |
| Debt is registered | same | A debt `ref` has no register entry, an entry is unused, or a register count differs from the list |
| Docs match code | same | The rule list in quality-gates.md or the module tree in docs/v2/06 §2 drifts |
| The baseline cannot grow unseen | `gate.maintainability` with a base; CI `maintainability` job | An accepted entry is added, raised or reclassified, a setting is loosened, tests or assertions drop, or more sources are excluded, without a matching approval from a base approver |
| Tests are not switched off | `weakened-test` | `.skip`, `.only`, `.todo`, `xit`, `skipIf(true)`, `expect(<literal>)` |
| Agents ask before accepting debt | `project.maintainability-baseline` policy | `--accept` or `--approve` runs without the person |
| CLI boundary | `tests/architecture/dependency-rules.test.ts` | The CLI imports `adapters`, `installer` or `isolation` beyond the two recorded TD-05 imports, or a file inside a Core module |
| No import cycles | same | Any runtime cycle between source files |
| No accepting without a reason | `tests/unit/quality/maintainability-gate.test.ts`, `tests/security/maintainability-bypass.test.ts` | A reason is missing, a placeholder, or under three words |
| No silent pass | same | The gate reports PASS when it measured nothing, the settings are invalid, the parser fails a known sample, or the base cannot be read |

## What is not enforced

- **Languages:** only TypeScript and JavaScript are measured; other projects get NOT_VERIFIED from the gate and
  the rule and review checklist as guidance. A language pack would need, per language: a parser the project
  already has (no new dependency), the same symbol keys (file and function path), a canary sample, and its own
  thresholds; none is planned until a project asks for one.
- **Local variable names:** measured and rejected as a rule (166 generic locals in `src`, nearly all loop variables
  or one-line results); review covers them.
- **Weaker assertions** (`toBe` → `toBeDefined`, `expect(x).toBe(x)`) and snapshot updates are not detected; the
  review checklist covers them.
- **Templates** that `create` copies into new projects are measured: 10 of 30 findings were fixed and 20 proposed as exemptions; their 22 `@ts-nocheck` lines were removed, with an end-to-end test on the generated files; the reasons
  and the proposed classification are in the [register](../engineering/tech-debt-register.md#template-exemptions).
- **Code-owner review** takes effect only when branch protection requires it, which is a repository setting the
  owner controls.
- **Spec Core and context packs** carry the standards only through the project constitution (P-007, P-008 in a
  constitution drafted by `spec constitution`); an existing `specs/constitution.md` is never rewritten.

## Remaining debt

See the [technical debt register](../engineering/tech-debt-register.md). Largest items: `runHost` (TD-03, 137
lines), the CLI functions `commandMemory`, `commandRun`, `commandSpecIntel` (TD-01, 99–120 lines), the 47
functions with more than four parameters (TD-02, correctness), and the two CLI imports that bypass the app layer
(TD-05).
