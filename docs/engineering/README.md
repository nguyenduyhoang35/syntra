# Engineering Integrity

How Syntra's own code is written, reviewed and kept maintainable, and how the same discipline reaches the
projects Syntra configures. Each standard says where it is enforced; a standard with no enforcement says so.

| Document | What it covers |
|---|---|
| [Constitution](constitution.md) | The five principles every change is judged by |
| [Naming](naming.md) | Names for files, directories, functions, types, tests and constants |
| [Code structure](code-structure.md) | Layers, module boundaries, file size and where new code goes |
| [Comments and documentation](comments-and-docs.md) | Comments, TODOs and docs as claims to verify, not instructions |
| [Anti-shortcut policy](anti-shortcut.md) | What may never be done to make a check pass |
| [Architecture fitness](architecture-fitness.md) | Architecture rules that tests check |
| [Quality gates](quality-gates.md) | `gate.maintainability`: the 12 rules, thresholds and the ratchet |
| [AI implementation protocol](ai-protocol.md) | What an agent does before, during and after a change |
| [Review checklist](review-checklist.md) | Questions an independent reviewer answers |
| [Refactoring](refactoring.md) | When and how to refactor without changing behaviour |
| [Technical debt register](tech-debt-register.md) | Every accepted finding group, with its plan and exit condition |

## Where each standard is enforced

| Standard | Enforced by | Kind |
|---|---|---|
| Function length, complexity, nesting, parameters, file length | `gate.maintainability` (`src/core/maintainability/measure.ts`) | Blocking for this repository: `tests/architecture/maintainability.test.ts` |
| No `any`, no unexplained suppression, no empty `catch` | `gate.maintainability` | Blocking, as above |
| Every TODO/FIXME/HACK has a reference | `gate.maintainability` (`untracked-todo`) | Blocking, as above |
| No generic names (`utils`, `helpers`, `result`, …) | `gate.maintainability` (`generic-name`) | Blocking, as above; local variables are not checked |
| No duplicated function bodies | `gate.maintainability` (`duplicate-function`) | Blocking, as above |
| Layer boundaries, no import cycles, CLI uses Core only through an index | `tests/architecture/dependency-rules.test.ts` | Blocking |
| Accepted debt only shrinks and every group is in the register | `tests/architecture/maintainability.test.ts` | Blocking |
| The rule list in [quality gates](quality-gates.md) matches the code | `tests/architecture/maintainability.test.ts` | Blocking |
| Every `src/` and `src/core/` directory is in docs/v2/06 §2 | `tests/architecture/maintainability.test.ts` | Blocking |
| Lint and types | `npm run lint` (zero warnings), `npm run typecheck` | Blocking in CI |
| Readable first, explicit over implicit, comments match code | [Review checklist](review-checklist.md), `agent.code-reviewer`, `wf.review` | Review, not automated |
| AI protocol before/during/after | `rule.engineering-integrity` (always loaded), `wf.build` | Instruction, not automated |

## In projects Syntra configures

- `rule.engineering-integrity` is always loaded in every profile.
- `wf.build` carries the protocol; `wf.review`, `skill.code-review` and `agent.code-reviewer` carry the independent review.
- `gate.maintainability`: `npx create-syntra foundation maintainability` measures, `--accept --reason "…"` records
  debt (a person's decision), `--tighten` lowers it, and `--base <ref>` fails on baseline growth that no approver
  approved. Once a project keeps `.syntra/maintainability.json`, `gates run` requires the gate; CI runs it against
  the target branch of every pull request.
- `spec constitution` drafts P-007 and P-008 from this standard into `specs/constitution.md`, which context packages carry.
- Team modes run the gate in the review stage, and in the baseline and refactor stages of the refactor mode
  (`src/core/team/workflow.ts`).

## Not enforced yet

Listed in [the audit](../audits/ENGINEERING-INTEGRITY-AUDIT.md#what-is-not-enforced): languages other than
TypeScript and JavaScript, generic local variable names, unused exports, test weakening, and projects whose
constitution predates P-007/P-008.
