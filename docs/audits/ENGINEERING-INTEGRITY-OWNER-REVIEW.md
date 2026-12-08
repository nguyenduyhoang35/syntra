# Engineering Integrity: Owner Review

| Field | Value |
|---|---|
| Date | 2026-12-08 |
| Branch | `engineering/integrity-system`, all changes uncommitted in the working tree |
| Base | `origin/main` = `77f33f97bdb784a1aa8def92a8b3d5c8053fe53a`, fetched from GitHub on 2026-12-08 (`HEAD` is the same commit) |
| Prepared for | The repository owner (`nguyenduyhoang35`), who is the only person who can approve the baseline |
| Not done | No approval, no `--accept`, no commit, push, pull request, merge, publish or GitHub setting change |
| Related | [Audit](ENGINEERING-INTEGRITY-AUDIT.md) · [Adversarial review](ENGINEERING-INTEGRITY-ADVERSARIAL.md) · [Debt register](../engineering/tech-debt-register.md) |

## Update: hardening round (2026-12-08, later the same day)

Sections 1, 4, 7 and 8 describe the code as it was when this review was written. Since then:

| Then | Now |
|---|---|
| Any `--by` approved the first baseline (`baseline.ts:76`); `--by` was never authenticated | Approvals are SSH signatures (`ssh-keygen -Y sign`) over repository, base commit, reviewed candidate commit, growth digest, signer, time and reason. They verify against the base's `.syntra/allowed_signers`, or, for the first baseline, against keys from outside the repository (in CI, the owner's GitHub signing keys). P1 and P3 are implemented in this form |
| CI ran the pull request's own checker (`ci.yml`, job `maintainability`) | `maintainability.yml` (`pull_request_target`) runs the target branch's checker on the pull request's git objects without installing or running anything from it. P2 is implemented; the old job is removed |
| The gate's code was not in CODEOWNERS | CODEOWNERS covers the gate source, its tests, the workflows, the settings and the register; changes to the files under `protected` are growth |
| `approvers` / `approvals` in the settings | Retired: the settings file is invalid if it still has them |
| Measured scope: 8 globs, `templates/` and `benchmarks/` left out (D3) | `templates/**`, `benchmarks/**` and `tests/**/*.cjs` are measured; 10 template findings fixed, 20 proposed as exemptions, benchmark fixtures, solutions and mutants excluded as test data, each in the register. Still part of what the owner approves |
| Test override 400 / 1200 (D4) | 300 / 1200: measured with no new finding (at 150: 6). Stricter than before; the owner may still choose otherwise |
| Template `lint` without ESLint configuration (D8) | Fixed: every template's declared scripts pass, and the template CI runs `lint` and `test` |

The owner steps in section 8 are replaced by the ones in
[the release report](../releases/TECHNICAL-PREVIEW-RELEASE-REPORT.md#owner-actions). The bypass scenarios and
mutations for the new mechanism are in [the adversarial review](ENGINEERING-INTEGRITY-ADVERSARIAL.md). P4 (a
narrower agent credential) still needs the owner. D1–D8 remain the owner's decisions; the release report has a
matrix with the current state of each.

## 1. Executive summary

- The branch adds `gate.maintainability` (14 rules), a ratchet over an accepted list, and baseline-growth checks
  against the pull request's target branch. Measured against `main`, the branch has 22 fewer findings (164 → 142)
  and no new or worse finding.
- Against `main`, which has no settings file, the gate reports **153 baseline changes** and FAILs until they are
  approved. That is the intended state: the whole accepted list and the settings are new.
- **The approval of this first baseline is not protected by the tool.** When the base has no settings, any name
  given to `--approve --by` is accepted (`src/core/maintainability/baseline.ts:76`). An agent could approve it
  and the gate would PASS. After the bootstrap, an agent can still type the owner's name, since `--by` is not
  authenticated. The only real controls are people and GitHub: review, a required status check, and who holds
  merge rights. Section 4 proposes fixes; none is implemented in this round.
- The gate's own code (`src/core/maintainability/**`, `src/quality/maintainability-gate.ts`) is not covered by
  CODEOWNERS, and CI runs the pull request's copy of it. A pull request can change the checker or the workflow
  step and still produce a green check (section 8).
- GitHub today: ruleset `bao-ve-main` is active on `main` (no deletion, no force push, pull request required with
  0 approvals); **no required status checks and no code-owner review**. The maintainability job therefore does
  not block a merge yet.
- The 22 `@ts-nocheck` lines in `templates/ui-configs/**` were all removable: generated Vite and Next.js projects
  for each UI library pass strict `tsc` without them. They were removed in this round, with an end-to-end test.
- Verification after the change: typecheck, lint, catalog validation pass; 1942 tests pass, 2 skipped;
  coverage 94.15% lines, 81.41% branches; the 45-case bypass suite passes; five new mutations each turned a
  bypass test red.

## 2. Git base

| Item | Value |
|---|---|
| `origin/main` | `77f33f97bdb784a1aa8def92a8b3d5c8053fe53a`, fetched with `git fetch https://github.com/nguyenduyhoang35/syntra.git '+refs/heads/main:refs/remotes/origin/main'` (nothing pushed) |
| `HEAD` | `77f33f97bdb784a1aa8def92a8b3d5c8053fe53a`: the branch has no commits of its own yet |
| Working tree | 70 tracked files changed (+1042 / −696), 21 new paths (`git status --short`); `git diff --check` clean |
| Growth digest against `origin/main` | `sha256:12538045cc11e263cf1de7ea8b28354e7bf973526ec6174a091f6b4c4681e25d` (153 lines) |

The local `main` and an earlier `origin/main` ref were stale; every number below uses the fetched SHA.

## 3. Baseline diff

### Why 153 lines

`main` has no `.syntra/maintainability.json`. The gate then reads the base with the built-in defaults: no accepted
entries, no approvers, `files` = every TypeScript and JavaScript extension (`src/quality/maintainability-gate.ts:111`,
`parseMaintainabilityConfig(null)`). Everything the branch's settings add or narrow is therefore growth:

| Growth | Lines | Detail |
|---|---:|---|
| Accepted entries added | 142 | 138 debt + 4 exemptions; none modified, removed or reclassified (there is nothing at the base to modify) |
| `approvers` added | 1 | `nguyenduyhoang35` |
| `exclude` added | 1 | `tests/fixtures/**` |
| `files` globs removed | 8 | The default `**/*.ts`, `**/*.tsx`, `**/*.mts`, `**/*.cts`, `**/*.js`, `**/*.jsx`, `**/*.mjs`, `**/*.cjs`, replaced by `bin/**/*.js`, `src/**/*.ts`, `tests/**/*.ts`, `scripts/**/*.{cjs,mjs,js}`, `foundations/source/**/*.{ts,tsx}` |
| `overrides` added | 1 | `tests/**`: `functionLines` 60 → 400, `fileLines` 500 → 1200 |
| **Total** | **153** | |

Unchanged from the defaults (no growth line): all six thresholds (60 lines, complexity 15, nesting 4, 4 parameters,
500 file lines, 8 duplicate lines), `tests` globs, `entryPoints`, generic names.

### Accepted entries by rule and register group

| Rule | Count | | Group | Count | Impact |
|---|---:|---|---|---:|---|
| `cyclomatic-complexity` | 61 | | TD-01 CLI functions | 23 | maintainability |
| `parameter-count` | 47 | | TD-02 parameters | 47 | correctness |
| `generic-name` | 14 | | TD-03 long functions outside the CLI | 53 | correctness |
| `function-length` | 13 | | TD-04 files over 500 lines | 3 | maintainability |
| `nesting-depth` | 4 | | TD-06 generic function names | 10 | maintainability |
| `file-length` | 3 | | TD-07 benchmarks and scripts | 2 | workflow |
| | | | Exemptions (`src/shared`, `src/adapters/common`, `tests/helpers`, `tests/unit/shared`) | 4 | n/a |

No entry has a security impact. TD-05 (two CLI imports) is enforced by `tests/architecture/dependency-rules.test.ts`,
not by this list.

### What narrowing `files` leaves out

| | `main`, defaults | Branch, defaults | Branch, its settings |
|---|---:|---:|---:|
| Files measured | 597 | 619 | 414 |
| Test cases / assertions counted | 1311 / 3665 | 1390 / 3814 | 1373 / 3788 |

205 files measured by the defaults are not measured by the branch's settings. Measured on their own with the
default thresholds they hold 54 findings (76 before the template change in section 6):

| Area | Files | Findings |
|---|---:|---|
| `templates/**` | 107 | 30: 5 `any`, 13 unused exports, 6 generic names, 6 duplicate placeholder screens |
| `benchmarks/suite/**` | 89 | 24: 9 complexity, 6 duplicates, 9 generic names |
| `examples/orders-api` | 5 | 0 |
| `tests/helpers/*.cjs` (fake hosts, isolation probe) | 3 | 0 (the 1 reported is the `helpers` directory name, already exempted) |
| `tests/fixtures/**` | 2 | 0 |
| `eslint.config.mjs`, `vitest.config.mts` | 2 | 0 |

The owner should decide on this scope explicitly (section 10, D3), since approving the 8 removed globs approves
leaving these files out.

## 4. Bootstrap approval: security analysis

### Code evidence

| Step | Code | Effect |
|---|---|---|
| Base settings | `src/quality/maintainability-gate.ts:111` reads `.syntra/maintainability.json` from the base revision; a missing file parses as the defaults | `approvers` at the base is `[]` |
| Verdict | `src/core/maintainability/baseline.ts:76`: `baseApprovers.length === 0 \|\| baseApprovers.includes(approval.by)` | With no base approvers, **any** approval whose digest matches is accepted |
| Writing an approval | `src/app/maintainability.ts:59` only checks that `--by` is not empty | The name is whatever the caller types |
| Binding | `growthDigest` is SHA-256 of the sorted growth lines (`baseline.ts`) | Bound to the exact change, not to a commit, a base SHA or an identity |

### Answers

| Question | Answer |
|---|---|
| Who may approve when the base has no settings? | Anyone. The design treats "no approvers at the base" as "approvers unknown" and accepts the first approval. |
| Is there a trust root? | Not in the tool. The trust root is outside it: who can merge into `main` and what GitHub requires before a merge. |
| Does adding `nguyenduyhoang35` in this PR create self-granting? | It does not grant anything to this PR (approvers come from the base, test S09), but it does not protect this PR either: the bootstrap is approved by whoever runs `--approve` first. |
| Can an agent create an approver and approve itself? | **Yes, at bootstrap.** Reproduced in a temporary repository: the agent ran `--approve --by agent` on a PR that also set `approvers: [owner]`; the gate PASSed. On a later PR, `--by agent` FAILs (not a base approver), but `--by owner` typed by the agent PASSes. |
| How is approval tied to the diff and the commit? | To the diff, by digest: any further growth changes the digest and the approval no longer matches (S03, S08). Not to a commit or person. |
| Is it compatible with CI when the target is an old `main`? | Yes: a base without settings is read as the defaults (above); an unreadable base or invalid base settings give NOT_VERIFIED, never PASS (S10). |

Mitigations that exist now: the `project.maintainability-baseline` policy makes an agent running under Syntra ask
before `--accept` / `--approve` (S27), and `safety.runtime-state-*` deny agent writes to `.syntra` (S26). These only
bind agents launched through Syntra's hooks; an agent with a plain shell is not bound by them.

### Proposed (not implemented in this round)

| # | Proposal | What it closes | Cost |
|---|---|---|---|
| P1 | **Fail closed at bootstrap**: when the base has no approvers, growth cannot be approved from the file; the gate FAILs with "bootstrap needs the owner" | An agent's bootstrap approval turning the check green | The bootstrap PR stays red; the owner merges it knowingly before making the check required (sequence in section 8) |
| P2 | **Run the base's checker in CI**: build `bin/cli.js` from `origin/$BASE_REF` in a second checkout and run it on the PR tree | A PR that edits the gate code or its tests to pass itself | One extra checkout and build in the job |
| P3 | **Sign approvals**: an approval counts only if the commit that adds it is signed by a key listed in an `allowed_signers` file at the base, checked with `git verify-commit` in CI; the owner keeps the key behind user presence (hardware key or OS prompt) | An agent typing the owner's name | Owner sets up commit signing; agents never get the key |
| P4 | **Give agents a narrower GitHub credential**: a fine-grained token for this repository with contents and pull-request write only, no administration, no variables, no merge on `main` | An agent merging, or changing rulesets, with the owner's credential | Owner creates the token; the agent session uses it instead of the owner's `gh` login |

P1 and P2 are code changes in this repository; P3 and P4 need the owner. Without P3 or P4, while an agent works
with the owner's own GitHub login, GitHub cannot tell the two apart, and code-owner review cannot help on PRs that
the owner's account opens (GitHub does not let an author approve their own PR).

## 5. Debt: proposed decisions

| Item | Proposal | Reason |
|---|---|---|
| TD-01 (23), TD-03 (53), TD-04 (3), TD-06 (10), TD-07 (2) | **Approve as debt** | Recorded values only go down; each has a plan in the register |
| TD-02 (47 parameter counts, correctness) | **Approve as debt, fix when touched** | Mass conversion to option objects without a functional reason is churn; the risk is swapped positional arguments, which the next change to each function should remove |
| 4 directory exemptions | **Approve** | Documented modules; the exemption names the directory, new code in it is still measured (S19) |
| `exclude tests/fixtures/**` | **Approve** | 2 fixture files, 0 findings |
| `override tests/** 400 / 1200` | **Owner's choice; suggest 300 / 1200** | The longest test functions are `describe` callbacks: 262 lines at most, 6 over 150, 20 over 100. 300 costs nothing today and leaves less room than 400; 150 would add 6 accepted entries or 6 splits |
| Removed `files` globs (205 files out) | **Do not approve as is: decide scope first** | `benchmarks/suite` (24 findings) and `tests/helpers/*.cjs` are project code; templates are covered in section 6 |
| `approvers: [nguyenduyhoang35]` | **Approve only through the sequence in section 8** | Approving it through `--approve` today proves nothing (section 4) |

## 6. The 22 template `@ts-nocheck` lines

All 22 were line 1 of a file in `templates/ui-configs/**`, and `mergeUiLibrary` (`src/app/templates.ts:108`) copies
those files byte for byte into every `create --ui` project. The generated project's `tsconfig.json` is strict and
includes `src`, so the line was the only thing stopping its own `tsc` from checking them.

| Library | Files (line 1 each) | Copied to |
|---|---|---|
| antd | `components/{Button,Card,Input}.tsx`, `components/index.ts`, `provider.tsx`, `theme.ts` | `src/components/ui/`, `src/components/AntdProvider.tsx`, `src/lib/antd-theme.ts` |
| chakra | `components/{Button,Card,Input}.tsx`, `components/index.ts`, `provider.tsx`, `theme.ts` | `src/components/ui/`, `src/components/ChakraProvider.tsx`, `src/lib/chakra-theme.ts` |
| semantic | `components/{Button,Card,Input}.tsx`, `components/index.ts`, `setup.ts` | `src/components/ui/`, `src/lib/semantic-setup.ts` |
| shadcn | `components/{button,card,input}.tsx`, `components/index.ts`, `lib/utils.ts` | `src/components/ui/`, `src/lib/` |

**Why it was there:** no reason is recorded (the files arrive in the initial commit). The repository's own
typecheck and lint never read `templates/`, so the line was not needed for Syntra's build either.

**Check on real generated output:** `create <name> -t frontend -f {vite,nextjs} -u {shadcn,antd,chakra,semantic} -y`
into a scratch directory, `npm install --ignore-scripts`, then the project's own `tsc -p tsconfig.json --noEmit`
before and after deleting the line:

| | shadcn | antd | chakra | semantic |
|---|---|---|---|---|
| Vite, with the line | 0 errors | 0 | 0 | 0 |
| Vite, without | 0 errors (6 UI files checked) | 0 (8) | 0 (8) | 0 (7) |
| Next.js, with the line | 0 | 0 | 0 | 0 |
| Next.js, without | 0 (5) | 0 (6) | 0 (6) | 0 (6) |

A deliberate type error added to a generated file was reported, so the check was live.

**Classification:** all 22 are **A** (fixed now and verifiable). None needed B or C.

**Changed:** the 22 lines are deleted. `tests/e2e/cli.test.ts` now creates a project for each UI library through
`bin/cli.js` and fails if a generated file carries `@ts-nocheck`, `@ts-ignore` or `@ts-expect-error`, or if the
project's tsconfig stops being strict over `src`. Putting the line back into `chakra/theme.ts` turned that test red.

**Not covered by an automated test:** the type check itself, because it needs each library downloaded. The
`Templates` workflow downloads dependencies, but its matrix creates projects without `--ui`; adding the four UI
libraries to it is decision D6. The 5 `any` in `templates/backend-nestjs` are unchanged and listed in the register.

**Observation outside this scope:** a generated Vite project has a `lint` script but no ESLint configuration, and
ESLint 9 refuses to run; `npm run lint` fails in every new Vite project.

## 7. Open gaps

Evidence classes: **mutation** = a deliberate break of the protection made a test fail; **test** = a test exercises
it, no mutation run; **review** = only code reading; **open** = nothing stops it.

| Gap | Status | Evidence |
|---|---|---|
| Accepted list edited, settings loosened, entries reclassified | Protected | Mutation: verdict forced to approved → 15 cases fail |
| Tests deleted, assertions removed | Protected | Mutation: assertion totals check off → S14 fails |
| `.skip`, `.only`, `.todo`, `xit`, `skipIf(true)`, `expect(<literal>)` | Protected | Mutation: `weakened-test` off → 6 cases of S13 fail |
| Sources moved under an excluded path | Protected | Mutation: excluded count check off → S12 fails |
| Placeholder or missing reasons | Protected | Mutation: reason check off → S04 fails |
| Agent running `--accept` / `--approve` under Syntra | Protected for Syntra-launched agents | Mutation: policy `ask` → `allow` → S27 fails |
| Gate skipped or named but optional | Protected | Mutation: not required on adoption → S23, S24 fail |
| Broken parser reporting "clean" | Protected | Mutation: canary off → S21 fails |
| Same-name functions, 1 MiB files, `bin/` sources, hidden TODO/catch/ignore forms | Protected | Test (S15–S17, S20), no mutation |
| **Bootstrap approval by anyone** | **Open** | Reproduced (section 4) |
| **`--by` with someone else's name** | **Open** | Reproduced (section 4) |
| **PR edits the gate code, its tests or the CI step** | **Open** | Review: CI builds the PR's code; CODEOWNERS does not list `src/core/maintainability/**`, `src/quality/maintainability-gate.ts`, `tests/security/**`, `tests/architecture/**` |
| Weaker assertions (`toBe` → `toBeDefined`), `expect(x).toBe(x)`, snapshot rewrites | Open | Review checklist only |
| `as unknown as T` | Open | Review only; 6 in `src`, 2 in `tests`, none added by this branch |
| New exemption or wider exemption | Protected | Test: added or reclassified entries are growth (S05, S11) |
| Baseline changed to hide a finding | Protected when CI passes `--base`; open locally | Test S01–S03; locally the gate trusts the file (documented) |
| Files hidden with `.gitignore` | Open | Review: `git ls-files --exclude-standard` honours it |
| Anonymous functions renumbered | Open, low | Review |

## 8. CI and branch protection

### What CI does (`.github/workflows/ci.yml`, job `maintainability`, check name `maintainability baseline`)

| Question | Finding |
|---|---|
| Runs on pull requests? | Yes, only on `pull_request` (`if: github.event_name == 'pull_request'`); pushes to `main`, `develop`, `feature/**` do not run it |
| Correct base? | Yes: `--base "origin/$BASE_REF"` with `BASE_REF = github.base_ref`, after `fetch-depth: 0` |
| Bypass with another command? | `gates run --skip gate.maintainability` gives NOT_VERIFIED (S24); CI calls `foundation maintainability` directly, so `--skip` does not apply |
| Bypass by editing the workflow? | **Yes.** `pull_request` runs the workflow file from the PR, so a PR can drop `--base` or add `\|\| true` and still report the same check name |
| Bypass by editing the gate? | **Yes.** The job builds and runs the PR's own `src/` (P2 closes this) |
| CODEOWNERS coverage | `.syntra/maintainability.json`, the debt register, `.github/workflows/`, `.github/CODEOWNERS`, `catalog/policies/`. Missing: the gate code and its tests |
| Release | `release.yml` publishes only from `refs/heads/main`, so a gated `main` gates releases |

### GitHub settings today (read on 2026-12-08, not changed)

Ruleset `bao-ve-main` (active, target the default branch, no bypass actors): deletion and non-fast-forward
blocked, branch creation restricted, pull request required with **0 approvals**, `require_code_owner_review: false`,
required status checks: **none**. Classic branch protection: not set.

### Owner actions, in order

1. Decide D1–D8 (section 10).
2. Review this branch's diff yourself, in particular `.syntra/maintainability.json` and the register.
3. From your own terminal, not an agent session, run
   `node bin/cli.js foundation maintainability --approve --base origin/main --by nguyenduyhoang35 --reason "<your reason>"`,
   commit and open the pull request yourself.
4. Merge it after the `maintainability baseline` check is green (or knowingly red if P1 is adopted first).
5. Then, in ruleset `bao-ve-main`: add the required status check `maintainability baseline` (and the `test` jobs
   you rely on); keep bypass actors empty.
6. If anyone else will review: set required approvals to 1 and require code-owner review. On a single-maintainer
   repository, code-owner review blocks your own PRs (an author cannot approve), so P3/P4 are the effective controls.
7. Extend CODEOWNERS to the gate code and its tests (D5).
8. Create the narrower agent credential (P4) and revoke the npm token that was shared earlier.

## 9. Evidence

Run on 2026-12-08 on the working tree described in section 2, after the template change. The code-search check
the owner requires before any build was run first and found nothing.

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` (`--max-warnings 0`) | exit 0 |
| Catalog | `npm run catalog:validate` | exit 0 |
| Tests and coverage | `npm run test:coverage` | 129 files; 1942 passed, 2 skipped; lines 94.15%, statements 91.02%, functions 94.34%, branches 81.41% (unchanged from before the template change) |
| Bypass suite | `tests/security/maintainability-bypass.test.ts` | 45 of 45 pass |
| New mutations | weakened-test, excluded count, reason check, policy effect, assertion totals | each turned its scenario red; every source file restored and compared byte for byte |
| Template output | `create` × 4 UI libraries × 2 frameworks, `npm install --ignore-scripts`, project `tsc --noEmit` | 0 errors without `@ts-nocheck` (section 6) |
| Self gate, no base | `node bin/cli.js foundation maintainability` | PASS: 414 files, 1 excluded, 0 new, 0 worsened, 138 debt, 4 exempted |
| Self gate, against `main` | `… --base origin/main` | FAIL: 153 baseline changes not approved (expected until D1) |
| Diff hygiene | `git diff --check` | clean |

| | Before this round | After |
|---|---|---|
| Tests | 1938 passed, 2 skipped | 1942 passed, 2 skipped |
| `@ts-nocheck` in templates | 22 | 0 |
| Findings in files outside the measured set | 76 | 54 |
| Growth digest | `sha256:1253…e25d` | same (templates are not in `files`) |

## 10. Owner decisions

| # | Decision | Options |
|---|---|---|
| D1 | Approve the 153-line baseline? | Approve as listed / approve after D3 and D4 change it / reject |
| D2 | How to close the bootstrap gap (section 4) | P1 + P2 in the next round (code) / P3 signing / P4 credential / accept the risk and rely on review |
| D3 | Measured scope | Keep the 8 narrowed globs / add `benchmarks/suite/**` and `tests/**/*.cjs` (accepting their findings) / add `templates/**` as TD-08 |
| D4 | Test override | Keep 400 / 1200 / lower `functionLines` to 300 (no new entries) / 150 (6 entries or splits) |
| D5 | CODEOWNERS for the gate code and tests | Add `src/core/maintainability/`, `src/quality/maintainability-gate.ts`, `src/app/maintainability.ts`, `tests/security/`, `tests/architecture/` / leave |
| D6 | Type-check `--ui` output in CI | Add the four UI libraries to the `Templates` workflow / leave as a manual check |
| D7 | Ruleset changes in section 8, step 5–6 | Apply / defer |
| D8 | Template `lint` script without an ESLint config | Fix in a template round / leave |

## Conclusions

- **Engineering Integrity Implementation: NOT READY.** The checks work and are proven by tests and mutations, but
  bootstrap approval accepts anyone (`baseline.ts:76`) and CI runs the checker from the pull request itself.
  Until P1/P2 or the owner's controls in section 8 are in place, a green check does not prove that the owner
  approved the baseline.
- **Baseline Approval: READY FOR OWNER REVIEW.** The 153 changes, their origin, the files left out of measurement,
  the debt by group and a proposal for each are listed above; nothing has been approved.
- **Technical Preview Product Readiness: NOT ASSESSED.** This review covers the quality-control system, not the
  Syntra product. One product issue was seen in passing (section 6: generated Vite projects cannot run `lint`).
