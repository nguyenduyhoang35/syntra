# Independent Review Checklist

The reviewer reviews the **change**, not the author's account of it. The description, commit message, comments
and any AI-written summary are claims to check against the diff and the tests. Carried by `wf.review`,
`skill.code-review` and `agent.code-reviewer`; the reviewer agent has no write access.

## 1. Did any check get weaker? (Critical unless the reason is stated and sound)

- [ ] No test skipped, deleted or commented out; no assertion loosened; no snapshot updated without reading the diff
- [ ] No new `any`, `@ts-ignore`, unexplained `@ts-expect-error` or `eslint-disable`, empty `catch`
- [ ] No threshold raised, override added or rule disabled
- [ ] No new accepted maintainability debt, or each has a reason, a register id and the approver's agreement
- [ ] Gates that could not run are reported as NOT_VERIFIED, not PASS

## 2. Is it correct?

- [ ] The tests fail without the change and pass with it; edge cases and error paths are covered
- [ ] The description matches what the code does

## 3. Can a new reader follow it?

- [ ] Names say what things are ([naming](naming.md)); no generic names
- [ ] Nothing implicit: no hidden state, no side effects behind query names, no magic values
- [ ] Comments explain why and are true; TODOs have references; docs touched by the change are still accurate

## 4. Is it the right size and shape?

- [ ] The smallest change that solves the problem; no speculative options or abstractions
- [ ] Refactor and behaviour change are not mixed
- [ ] New code sits in the right layer ([code structure](code-structure.md)); architecture tests pass

## 5. Did maintainability hold?

- [ ] `gates run --gate gate.maintainability`: 0 new, 0 worsened
- [ ] Improvements were tightened into the baseline

## 6. Security and performance

- [ ] No secret in code, logs or evidence; inputs validated at the boundary
- [ ] No unbounded work on user-sized input

## Output

Critical / Important / Suggestion / Good, each with `file:line` and a concrete fix.
