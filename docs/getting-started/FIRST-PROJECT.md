# Your first project

A walk through three jobs on the sample [orders-api](../../examples/orders-api/README.md): understand
code you did not write, fix a bug with proof, and take a feature from requirement to verified
evidence. Every command here is run by `tests/e2e/sample-workflows.test.ts` on each change to Syntra,
with fixed edits standing in for what the agent writes.

Some commands below are experimental (`repo`, `foundation`, `impact`, `spec`, `plan`). In the
Technical Preview they run with a notice; in the Private Beta add `--experimental` or set
`SYNTRA_EXPERIMENTAL=1`.

## 0. Set up

```bash
cp -R examples/orders-api ~/orders-api && cd ~/orders-api
git init -q && git add -A && git commit -qm sample
syntra init --adapter claude-code --yes      # or codex, or claude-code,codex
git add -A && git commit -qm "add syntra"
syntra gates run
```

Expected: `gate.build`, `gate.unit-tests` and `gate.security-scan` PASS; `gate.lint` and
`gate.coverage-80` NOT_VERIFIED, because the sample has no linter or coverage tool. Exit code 2. That
is the honest answer, not a failure of Syntra.

## 1. Understand the code (read-only)

```bash
syntra repo index
syntra repo map                 # modules, languages, who uses whom
syntra foundation facts         # languages, frameworks, test tools, with the file each fact came from
syntra impact src/orders.js     # what depends on it, and which tests cover it
```

None of these change your source. In Claude Code, ask the agent to explain the codebase; the
installed rules point it at the same index.

## 2. Fix the bug, with proof

The bug: a 10 % coupon on 2000 gives 1990 instead of 1800.

1. Turn on per-test reports (Node.js 20.11+): add `.syntra/gates.json` as shown in the
   [sample README](../../examples/orders-api/README.md#per-test-reports-for-the-regression-gates), and
   commit it.
2. Work on a branch: `git switch -c fix/percent-coupon`.
3. In Claude Code: `/fix-issue A percent coupon subtracts cents, not a percentage`. The workflow asks
   the agent to write the failing test first. By hand, add to `test/orders.test.js`:

   ```js
   test('a percent coupon takes that share off', () => {
     assert.equal(applyCoupon(2000, { type: 'percent', value: 10 }), 1800);
   });
   ```

4. Before the fix:

   ```bash
   syntra gates run --gate gate.regression-proof,gate.no-regression
   ```

   `gate.unit-tests` FAIL and `gate.regression-proof` FAIL: a new test alone proves nothing.
5. Fix `applyCoupon` in `src/orders.js`
   (`amount - Math.round((amount * coupon.value) / 100)`), run the same command: all PASS. The
   regression proof checks that the new test fails on the base commit and passes now, and
   `gate.no-regression` checks that no test that passed before fails now.

## 3. A feature from requirement to evidence

```bash
syntra spec specify "Add GET /orders/:id/receipt with subtotal, discount and total" --id receipt
syntra spec check receipt       # lists the open questions (exit 1 until answered)
syntra spec clarify receipt --answer "Q-1=Any API client" --answer "Q-2=404 for an unknown order" --answer "Q-3=Persistence"
```

Edit `specs/receipt/spec.md`: write each requirement with its success criterion and the name of the
test that proves it, and the tasks that cover it, for example:

```markdown
- FR-001: GET /orders/:id/receipt returns subtotal, discount and total
  - SC-001: Given a 10% coupon on 2000, when the receipt is read, then the total is 1800. Test: `receipt lists subtotal, discount and total`
```

```bash
syntra spec check receipt       # Consistent
syntra spec plan receipt        # locks the requirements and tasks
syntra spec checkpoint receipt T-001 in-progress
syntra spec resume receipt      # after a break: where you stopped
```

Implement (in Claude Code: `/build`), with the test named in SC-001. Then:

```bash
syntra spec checkpoint receipt T-001 done
syntra spec verify receipt      # one row per criterion: requirement, test, PASS/FAIL
```

`verify` passes only when every criterion's named test ran and passed.

## 4. Review before you commit

In Claude Code, `/review`; in Codex, `$review`. The review workflow covers correctness, readability,
architecture, security and performance. Syntra has no CLI review command: the review is done by the
agent, and the gates are the evidence it cites.

## 5. Undo, if you want

```bash
syntra uninstall                # every file Syntra wrote or changed is back as before `init`
```

Your own work (the fix, the test, `specs/`) and `.syntra/` (gate runs, journals, backups) stay.

## Where next

- [Workflows](../guides/workflows.md): every workflow, and how far each is verified
- [Troubleshooting](TROUBLESHOOTING.md)
