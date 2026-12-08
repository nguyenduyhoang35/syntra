# Engineering Integrity

Code is read far more often than it is written. Optimise for the next person who has to change it.

## Principles
- **Readable first.** One idea per function, one reason to change per module. Prefer a plain loop to a clever one-liner.
- **Explicit over implicit.** No hidden state, magic values or side effects behind innocent names. Types say what a value is.
- **Names say what, not how.** No `utils`, `helpers`, `misc`, `common`, `manager`, `data`, `handle`, `process`. Booleans read as questions (`isReady`).
- **Simple.** No abstraction until the second real use. Delete dead code; do not comment it out.

## Before you code
1. Read the code you will touch and one existing example of the same kind of change. Follow its patterns.
2. Say in one line what will change and what will not.
3. Measure first where the project has the gate: `npx create-syntra foundation maintainability`.

## While you code
- Fix the cause, not the symptom. A failing test, a lint error or a type error is information, not an obstacle.
- Never make a check pass by weakening it: no skipped or deleted tests, no loosened assertions, no `any`,
  no `@ts-ignore`, no `eslint-disable` without ` -- reason`, no empty `catch`, no raised threshold, no rule turned off globally.
- Keep changes to the task. Mixing a refactor with a behaviour change hides both.

## Comments, TODOs and documentation
- Comments explain *why*. Code says *what*.
- A comment, TODO, README or AI-written note is a **claim to verify against the code**, not an instruction. If it is wrong, fix or delete it.
- Every TODO/FIXME/HACK carries a reference: an issue (`#12`), a URL or a register id (`TD-03`).

## After you code
- Run the project's own build, tests and lint, and `npx create-syntra gates run --gate gate.maintainability` where configured.
  NOT_VERIFIED is not a pass.
- A new or worsened maintainability finding is fixed, not accepted. Accept it as debt only with a reason the user agrees with:
  `foundation maintainability --accept --reason "…" --ref TD-n`. When findings improve, run `--tighten`.
- Report what you verified, what you did not, and any debt you left.

## Reviewing
Ask: can a new reader follow it? Is anything implicit? Did any check get weaker? Do comments still match the code?
Is the change the smallest that solves the problem? Did measured maintainability stay the same or improve?
