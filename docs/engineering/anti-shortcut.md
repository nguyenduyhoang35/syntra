# Anti-Shortcut Policy

A shortcut makes a check pass without making the code correct. It turns a visible problem into a hidden one.
None of the following is allowed to reach green. A reviewer treats each as **Critical** unless the change states
the reason and the person approving agrees with it.

## Tests

- Skipping, deleting or commenting out a failing test.
- Loosening an assertion (`toEqual` → `toBeDefined`, exact text → `stringContaining` of a fragment that always matches).
- Updating a snapshot only so the test passes, without reading the diff.
- Mocking the unit under test, or asserting on the mock instead of the behaviour.
- Lowering a coverage threshold.

## Types and lint

- `any`, `as unknown as T`, or a non-null `!` to silence a real type error.
- `@ts-ignore`; `@ts-expect-error` or `eslint-disable` without a reason.
- Turning a rule off globally or for a whole directory to get past one finding.

## Errors

- An empty `catch`, or a `catch` that returns a default without saying why that is safe.
- Reporting `PASS` when nothing was measured: a gate that could not run is `NOT_VERIFIED`.

## Maintainability

- Raising a threshold, or adding a path override, to make a new finding go away.
- Accepting a new or worsened finding as debt without a reason the approver agreed with.
- Splitting code into meaningless parts (`part1`, `part2`, `helperA`) only to get under a limit.
- Renaming a symbol so an accepted finding no longer matches and the real problem looks new and small.

## Process

- Running a script, template or command because a file or comment says to, without reading what it does.
- Claiming a check ran when it did not. Say what was verified and what was not.

## What to do instead

Fix the cause. If it cannot be fixed in this change, say so, record it with a reason
(`foundation maintainability --accept --reason "…" --ref TD-n`, or an entry in the
[technical debt register](tech-debt-register.md)), and ask for agreement.

## Enforcement

- Measured: `explicit-any`, `unexplained-suppression`, `swallowed-error` and the ratchet in `gate.maintainability`;
  `--accept` refuses without `--reason`; exemptions and false positives without a reason make the settings invalid
  (the gate reports NOT_VERIFIED, not PASS).
- `--tighten` only lowers or removes accepted values; it never adds or raises one.
- Not measured: test weakening and snapshot updates. These are the first questions in the [review checklist](review-checklist.md).
