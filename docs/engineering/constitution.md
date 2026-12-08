# Engineering Constitution

Five principles. When two conflict, the earlier one wins. A reviewer may block a change that breaks one,
with the principle named.

## 1. Readability first

Code is read many more times than it is written. Write for the person who changes it next, who has not seen
this conversation.

- One idea per function, one reason to change per module.
- A plain loop beats a clever chain when the chain needs a comment to follow.
- The happy path reads top to bottom; guard clauses leave early.
- Measured by `gate.maintainability`: function length, cyclomatic complexity, nesting depth, file length.

## 2. Explicit over implicit

What a piece of code does, depends on and changes is visible where it is used.

- No hidden global state, no side effect behind an innocent name (`getX` does not write).
- Types say what a value is: no `any`; `unknown` plus a check at the boundary.
- Options are objects with names, not a row of positional arguments (more than four parameters is a finding).
- Errors are handled or passed on; an empty `catch` is a finding unless a comment says why it is safe.
- A suppression (`eslint-disable`, `@ts-expect-error`) says why; `@ts-ignore` is never used.

## 3. Names carry meaning

See [naming](naming.md). A name says what a thing is or does in the domain, not how it is built
(`pendingApprovals`, not `list2`; `src/core/maintainability`, not `src/utils`).

## 4. Single responsibility

A module owns one concern and the layers keep their boundaries ([code structure](code-structure.md),
[architecture fitness](architecture-fitness.md)). A function that parses, decides and prints is three functions.

## 5. Simplicity

- No abstraction before the second real use.
- No option, flag or extension point nobody asked for.
- Delete dead code; version control keeps it.
- The smallest change that solves the problem, with tests that prove it.

## How the constitution is applied

- Automated where it can be: [quality gates](quality-gates.md) and [architecture fitness](architecture-fitness.md).
- Everything else is a review question in the [review checklist](review-checklist.md).
- An exception is written down, with a reason, in `.syntra/maintainability.json` (exemption or false positive)
  or in the [technical debt register](tech-debt-register.md) (debt). It is never silent.
