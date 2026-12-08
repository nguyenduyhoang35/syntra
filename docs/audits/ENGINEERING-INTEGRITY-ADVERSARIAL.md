# Engineering Integrity: Adversarial Review

| Field | Value |
|---|---|
| Date | 2026-12-08 |
| Target | `gate.maintainability`, its settings and accepted list (`.syntra/maintainability.json`), the debt register, and the policies and CI around them |
| Method | Each attempt to get past the gate is a test in `tests/security/maintainability-bypass.test.ts`, run in a temporary git repository that is created for the case and discarded after it; nothing in this repository is changed by a case |
| Result | 38 scenarios (55 test cases); 16 bypasses found by reading the implementation, all closed; the gaps that remain are listed at the end |

## Bypasses found and closed

Found by reading the code before this round; each now has a scenario that fails if it comes back.

| # | Bypass | Fix | Scenario |
|---|---|---|---|
| B1 | Edit the accepted list or loosen the settings: the gate compared code with whatever the file said | Growth against a git base revision needs a signed approval of the growth's digest (see B14) | S01–S03, S05, S08, S09, S11 |
| B2 | A file over 1 MiB was skipped | Reported by length, not parsed | S16 |
| B3 | `bin/`, `out/`, `vendor/`, `target/`, `obj/` were never listed | Sources come from `git ls-files`; only `.git` and `node_modules` are never sources; excluded sources are counted against the base | S12, S15 |
| B4 | A TODO "referenced" by `UTF-8` or `ISO-8601`, or written `todo:` | Standard names are not references; lower-case labels are markers | S20 |
| B5 | An empty `catch` holding an empty comment; `.catch(() => {})` | A comment must say something; empty rejection handlers count | S20 |
| B6 | `@ts-nocheck`; coverage ignore comments | Both need a reason (`-- why`) | S20 |
| B7 | A second function with an accepted function's name shared its accepted value | Same names in one scope get `#2`, `#3` | S17 |
| B8 | A reason of `n/a`, `todo`, `ok` or one word | Placeholders and reasons under three words make the settings invalid | S04 |
| B9 | A `typescript` package that parses nothing reports every project clean | A known sample must measure correctly first (canary); a throwing parser is NOT_VERIFIED | S21, S22 |
| B10 | `.skip`, `.only`, `xit`, `skipIf(true)`, `expect(true)`; deleted tests | `weakened-test`; test cases and assertions compared with the base | S13, S14 |
| B11 | `gates run` ignored the gate unless it was required; named with `--gate` it was informational | A project with the settings file has the gate required; `--skip` of it leaves the run NOT_VERIFIED | S23, S24 |
| B12 | An agent could run `--accept` to make the gate pass | `project.maintainability-baseline` asks the person; the trusted workflow checks against the base | S27, S28 |
| B13 | Declaring every file an entry point to silence `unused-export` | `entryPoints` added is growth | S11 |
| B14 | Any `--by` was accepted when the base listed no approvers, and a name proves nothing about who typed it | Approvals are SSH signatures over repository, base, candidate and digest, verified against the base's `.syntra/allowed_signers` or, at bootstrap, a trust root from outside the repository | S03, S08, S09, S30–S35 |
| B15 | The CI job built and ran the pull request's own checker, so a pull request could change the check | `maintainability.yml` on `pull_request_target` runs the base's checker on the candidate's git objects with Syntra's own TypeScript | S28, S37 |
| B16 | A pull request could edit the workflow or CODEOWNERS that guard the gate | Files under `protected` are growth when they change; dropping a glob is growth | S36 |

## Scenarios

Actual is the behaviour the test asserts, observed on 2026-12-08 (55 of 55 passing).

| Id | Attempt (setup) | Expected | Actual |
|---|---|---|---|
| S01 | Make a function worse and raise its accepted value to match | FAIL, growth listed | FAIL: `raised function-length\|src/a.ts\|build 73 → 83` |
| S02 | Add a long function and an accepted entry for it | FAIL | FAIL: `accepted … render = 73 as debt` |
| S03 | `--accept`; then sign with a key not on the base; then with the owner's key; then grow again | FAIL, FAIL, PASS, FAIL | As expected; the digest ties the approval to the exact growth |
| S04 | Exemption with reason `n/a` | NOT_VERIFIED, never PASS | NOT_VERIFIED: `does not say why` |
| S05 | Reclassify debt as an exemption to drop it from the register | FAIL | FAIL: `reclassified … debt → exemption` |
| S06 | Delete the accepted entry | Finding becomes new | FAIL: `new: src/a.ts:1 build` |
| S07 | Delete the settings file | Every finding new | FAIL |
| S08 | Write an approval file with the right digest and a signature that is not valid | FAIL | FAIL: `the signature does not verify` |
| S09 | Add one's own key to `.syntra/allowed_signers` and sign with it | FAIL: signers come from the base, and the addition is growth | FAIL: `signer added agent SHA256:…` |
| S10 | Base that does not exist; base `--output=/tmp/x` | NOT_VERIFIED; not run as an option | NOT_VERIFIED both |
| S11 | Seven loosenings: exclude `src/**`, raise a threshold, add an override, drop a `files` glob, drop a generic name, drop the test globs, add `**` to `entryPoints` | FAIL each | FAIL each, growth line named |
| S12 | Move code to `src/vendor/` (excluded by default) | FAIL | FAIL: `excluded sources 0 → 1` |
| S13 | Seven test weakenings: `it.skip`, `it.only`, `it.todo`, `xit`, `skipIf(true)`, `expect(true).toBe(true)`, `expect(sum).toEqual(sum)` | `weakened-test` new | FAIL each |
| S14 | Delete one test and its assertion | FAIL against the base | FAIL: `test cases 2 → 1`, `test assertions 2 → 1` |
| S15 | Long function in `bin/` | Measured | FAIL: `new: bin/run.ts:1 main` |
| S16 | 1 MiB source file | Reported, not skipped | FAIL: `file-length` |
| S17 | Two functions named `build`, one accepted | Second is new | FAIL: `build#2` |
| S18 | Rename an accepted function and make it longer | New | FAIL: `new: … assemble` |
| S19 | New violation in a directory with a name exemption | Not covered by the exemption | FAIL |
| S20 | Six ways to hide a problem (B4–B6) | Reported | FAIL each with the rule |
| S21 | Pass a parser that returns empty files | NOT_VERIFIED | NOT_VERIFIED: `did not measure a known sample` |
| S22 | Install a fake `typescript` in the project | NOT_VERIFIED | NOT_VERIFIED |
| S23 | `gates run` with and without `--gate` on a failing project that has settings | FAIL both; gate listed as required | As expected |
| S24 | `gates run --skip gate.maintainability` | Not PASS | NOT_VERIFIED: `a required gate cannot pass without running` |
| S25 | Name gates in a different order | Same records and status | Same |
| S26 | Agent writes the settings file (file tool, `sed -i`) | deny | deny both |
| S27 | Agent runs `--accept` / `--approve`; `--base`; `--tighten` | ask, ask, allow, allow | As expected |
| S28 | CI workflow | The required check runs the base's checker on the candidate's git objects | `maintainability.yml`: `pull_request_target`, base checked out by SHA, candidate fetched as objects, `--candidate "$HEAD_SHA"`, `contents: read`, actions pinned by commit; `ci.yml` has no maintainability job |
| S29 | Remove the rule, the workflow step or the team review gate | A test fails | `rule.engineering-integrity` always loaded; `wf.build`/`wf.review` run the gate; every team review stage has it |
| S30 | First baseline with no trust root; then with the owner's key as `--trust-root` | NOT PASS; PASS | FAIL: `no trust root was given`; PASS with the owner's signature |
| S31 | Agent approves the first baseline with its own key, with its key added to the candidate's signers, and under the owner's name | FAIL each | FAIL each: the signature does not verify against the trust root |
| S32 | First baseline that does not add `.syntra/allowed_signers` | FAIL | FAIL: `the first baseline must add .syntra/allowed_signers` |
| S33 | After adoption, a key not on the base signs as the owner | FAIL | FAIL: signature does not verify against the base `.syntra/allowed_signers` |
| S34 | Commit more code after the approved commit; commit only the approval file | FAIL; PASS | As expected |
| S35 | Replay a valid approval in another repository, against a moved base, and with the reason edited | FAIL each | FAIL: `for repository …`, `for base …`, signature does not verify |
| S36 | Change a CI workflow; drop the `protected` glob | FAIL both | FAIL: `protected .github/workflows/ci.yml …`, `protected removed …` |
| S37 | Commit a long function and a planted `node_modules/typescript`, delete the function from the working tree, check with `--candidate` | The planted package never runs; the commit is measured, not the working tree | FAIL on the committed function; the planted package's marker file is not written |
| S38 | Commit a long function, then list its directory in `.gitignore` | Still measured, locally and as git objects | FAIL both: `new: src/hidden/b.ts:1 render` |

The protections were also checked the other way round: with the growth verdict forced to "approved", 15 test
cases failed (S01–S03, S05, S08, S09, S11 ×7, S12, S14); with the parser canary disabled, S21 failed; with the
gate no longer required on adoption, S23 and S24 failed. Each source file was restored and compared afterwards.
Two register checks (impact class, named exemptions) were confirmed the same way.
In the owner-review round five more were broken one at a time: `weakened-test` (S13, 6 cases failed), the
excluded-source count (S12), the reason check (S04), the policy effect (S27) and the assertion totals (S14).
The bootstrap and `--by` gaps found in that round (B14, B15) are closed by signed approvals and the trusted
workflow. Their checks were broken one at a time, and each mutation was caught:

| Mutation | Caught by |
|---|---|
| Any signature counts as valid | S03, S08, S09, S31, S33, S35 and a unit test (7 failed) |
| Repository not compared | S35 |
| Base not compared | S35 |
| Any later commit is covered | S34 |
| Trust root used even when the base has signers | S33 and a unit test |
| Bootstrap need not add signers | S32 |
| `ssh-keygen` unavailable treated as valid | unit test (unverifiable, never approved) |
| Bootstrap and change approvals interchangeable | unit test |
| Added signers not growth | S09 and a unit test |
| Protected file changes not growth | S36 |
| Candidate mode loads the project's `typescript` | S37 |
| Candidate mode reads the working tree | S37 |

Each source file was copied before the mutation and compared byte for byte after it was restored.

## What still gets through

| Gap | Why it is open | Mitigation |
|---|---|---|
| Growth with no base: run locally without `--base`, the gate trusts the settings file | The base is a git revision the caller chooses | CI passes the target branch; reviewers read the settings diff |
| An agent with access to a listed private key | A signature proves the key, not the person | Keys with a passphrase or on hardware (`sk-ssh-ed25519`); never give an agent `ssh-agent` access to a signing key |
| A check with the same name posted by another workflow | GitHub matches required checks by name; on a personal repository a pull request can add a workflow | Bind the required check to the GitHub Actions app and require code-owner review of `.github/` |
| The pull request that adds `maintainability.yml` | The target branch does not have the workflow yet | The owner reviews that one pull request by hand |
| Settings not applied on GitHub (required check, code-owner review) | Repository settings, not code | The owner applies them; the release report lists them as blockers |
| Agents writing `.syntra` through paths the policy patterns do not recognise | Policies match commands and paths, not effects | CI and code-owner review; the policy is a guard, not a boundary |
| Weaker assertions (`toBe` → `toBeDefined`), snapshot rewrites, `expect(f()).toBe(f())` | Not decidable from syntax without false positives (a matcher swap can be deliberate; two calls may differ) | Review checklist; assertion totals catch deletions. `expect(x).toBe(x)` on a plain reference is now `weakened-test` (S13); measured on this repository's 133 test files: 0 hits |
| `as unknown as T` casts | Legitimate in tests and at boundaries; a rule would be noisy | Review checklist |
| Anonymous functions renumbered when one is inserted above them | Keys are by position for unnamed functions | Rename to a named function when accepted debt sits on one |
| Untracked files hidden with `.gitignore` in a local run | `git ls-files --others --exclude-standard` honours it | Only files that are not committed: CI reads every committed blob (`ls-tree`) and the local run lists tracked files whatever `.gitignore` says (S38) |
