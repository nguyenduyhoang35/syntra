# Refactoring Policy

Refactoring changes structure, never behaviour. It is how accepted debt goes down.

## When

- **In passing:** a function you are changing anyway is over a limit → leave it no worse; better if cheap.
- **Planned:** a [register](tech-debt-register.md) entry with a plan → one entry, or one part of one, per change.
- **Not:** code you are not otherwise touching, in the middle of a feature change.

## How

1. Tests first. If the behaviour is not covered, add characterisation tests before moving anything.
2. Measure: `npx create-syntra foundation maintainability`.
3. Change in small steps, tests green after each: extract a named function, replace a branch chain with a map
   of named handlers, pass an options object instead of positional parameters, move a copy into one shared helper.
4. Measure again. The result has no new or worsened finding.
5. `foundation maintainability --tighten`, and update the register count.
6. Commit the refactor on its own, with a message that says no behaviour changed.

## Signs a refactor went wrong

- Tests had to change their assertions (behaviour changed).
- A function was split into parts that only make sense together (`part1`, `part2`).
- A finding disappeared by renaming the symbol rather than fixing it.
- An abstraction was added for a single use.

## In team modes

The refactor mode (`src/core/team/workflow.ts`) measures in its baseline stage and runs
`foundation maintainability --tighten` and `gate.maintainability` in its refactor stage.
