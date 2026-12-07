# Syntra post-merge readiness (2026-12-07)

| Field | Value |
|---|---|
| Repository | `nguyenduyhoang35/syntra`, package `create-syntra@2.1.1` |
| Starting point | `main` at `b74ceb4`, the merge of PR #3 (hardening round, [report](SYNTRA-HARDENING-REPORT.md)) |
| Work | Branch `hardening/post-merge-governance`: 4 commits on `b74ceb4`, then this report. Pushed and opened as PR #4 at the owner's request; the owner merged it into `main` as `1187b64`. No release, publish, dist-tag or settings change |
| Machines | macOS 26.2, Node.js 24.21.0 (local); Debian 12 VM under lima, kernel 6.1.0-53 aarch64, Node.js 24.23.0 (Linux isolation); GitHub-hosted runners (CI evidence of `b74ceb4` and of PR #4) |
| Who | An AI agent (Claude Code). This report is **not** a security review, a release approval or a sign-off |

## 1. Executive summary

- **Release gate (P0).** The release check read the ticked sign-off S1–S11 of earlier releases as
  approval for any version, so `npm publish` would have gone through for a new version on 2.1.1's
  sign-off. Now:
  - each version needs its own approval record, `releases/<version>.json`, bound to the package,
    version, dist-tag and release candidate commit;
  - the CI run named in the record is read from GitHub;
  - each required item needs a named person, a role, a time and a statement;
  - the historical list is reported apart and never counts.

  No approval exists, so `release:check` is NOT_READY and publishing is blocked until the owners sign.
- **CI on `b74ceb4` (P1).** PASS on GitHub: `CI` 8/8 jobs, `Templates` 7/7 jobs.
- **Linux isolation (P1).** Verified on a second kernel: Debian 12 with default settings, nothing
  loosened. 10b passes; the stated 10c difference is confirmed. The new Linux CI job passed on PR #4 (x86_64,
  Ubuntu 22.04), so Linux now has evidence on x86_64 as well.
- **Templates (P1).** The 7 template checks PASS in CI within their scope (install without scripts,
  typecheck, and build where the template has one). Unit tests, lint, audit and native builds are
  NOT_VERIFIED for every template.
- **Branch protection (P1).** Still 0 required approvals and no required checks. A proposal is written
  for the owner; nothing was changed.
- **Dependencies (P2).** The minimatch advisory is fixed (lockfile only); `npm audit`: 0 vulnerabilities.

Readiness: **Technical Preview** (§11).

## 2. Findings

IDs `PM-` are new in this round. Status: FIXED, OPEN (owner), RESIDUAL (accepted limit, stated),
NOT_VERIFIED.

### P0

| ID | Finding | Root cause | Fix | Evidence | Status |
|---|---|---|---|---|---|
| PM-01 (was SYN-08) | `release:check` was READY on 2.1.1's ticked sign-off; `prepublishOnly` would let a new version publish | Sign-off was a checkbox list with no version, commit or date; the check only asked whether every box was ticked | Per-version approval record (`src/app/release-approval.ts`, schema `release-approval`); report `release-check/v2` keeps gates, approvals and history apart; release notes must not be empty; dirty tree blocks; `--approval-template` prints a skeleton with every approval empty | 19 tests in `tests/unit/app/release-approval.test.ts` (§6); the old test that called ticked boxes READY now asserts NOT_READY | FIXED; owner approvals OPEN |

### P1

| ID | Finding | Evidence | Status |
|---|---|---|---|
| PM-02 | `prepublishOnly` does not run for `npm publish --ignore-scripts` or for publishing a tarball, so a person can still publish without the check | npm lifecycle behaviour; stated in [13 §2](../v2/13-release-checklist.md#2-owner-approval-for-each-release) | OPEN (owner): publish only from CI with npm trusted publishing, or require 2FA |
| PM-03 (was SYN-09) | `main` requires 0 approvals and no status checks | Ruleset 28852064 read through the API | OPEN (owner): [proposal](SYNTRA-BRANCH-PROTECTION-PROPOSAL.md) |
| PM-04 | With one collaborator, requiring an approval stops every merge (an author cannot approve their own pull request); the approval record is then only as strong as one person | `collaborators`: 1 admin | OPEN (owner): add a reviewer, or require checks only and say so |
| PM-05 (SYN-05, Linux) | On Linux, a host configuration file that does not exist at launch (`.mcp.json`, `.claude/settings.local.json`) can be created in the sandbox and later read by the host outside it | 10c on Debian 12: the file is created (stated difference). bubblewrap can mount only existing paths | RESIDUAL; follow-up proposed: after the run, refuse and move aside protected paths that appeared |
| PM-06 | The Linux CI job is new | First run on PR #4, CI run 47733776941: `restricted` SUPPORTED, 41 pass, 2 skipped, 10b PASS, 10c difference confirmed (§4) | FIXED |

### P2

| ID | Finding | Fix | Status |
|---|---|---|---|
| PM-07 (was SYN-14) | minimatch 11.0.6–11.0.9, GHSA-3924-r96c-gp9w (low, dev-only via typescript-eslint `^11.0.1`) | Lockfile to 11.0.10. Same dependencies as 11.0.9; the diff is a one-line fix (`Object.create(null)`); integrity matches the registry. Lint (which uses it) passes | FIXED |
| PM-08 | `SECURITY.md` said no support window was published; the 2.0.0 release notes promise 1.x security fixes until 2027-05-25 (OQ-08) | Corrected; whether that promise still holds after ADR-031 is for the owner | FIXED; decision OPEN |
| PM-09 (was SYN-15) | Template checks cover install, typecheck and build only | Scope stated in the matrix (§8); no check added without a run to prove it | RESIDUAL |
| PM-10 | Private vulnerability reporting disabled; no CODEOWNERS; Dependabot security updates disabled | Not changed (repository settings; owners must not be invented) | OPEN (owner) |
| PM-11 | A release now needs `gh` signed in to read the CI run | Stated in 13 §2 step 5; without `gh` the gate is NOT_VERIFIED and blocks | By design |

## 3. Files changed

`git diff --stat b74ceb4..HEAD` before this report: 19 files, 969 insertions, 72 deletions.

| Area | Files |
|---|---|
| Release gate | `src/app/release-approval.ts` (new), `src/app/release-check.ts`, `catalog/schemas/release-approval.schema.json` (new), `catalog/schemas/release-check.schema.json`, `tests/unit/app/release-approval.test.ts` (new), `tests/unit/app/release-check.test.ts`, `docs/v2/13-release-checklist.md`, `docs/v2/README.md`, `CHANGELOG.md` |
| Dependencies | `package-lock.json` (minimatch only) |
| Linux isolation | `.github/workflows/ci.yml` (job `isolation (ubuntu-22.04, bubblewrap)`), `scripts/verify-linux-isolation-vm.sh` (new), `docs/v2/12-runtime-isolation-security-report.md`, `docs/v2/11-runtime-threat-model.md`, `docs/guides/runtime-isolation.md`, `README.md`, `README.vi.md` |
| Security and governance docs | `SECURITY.md`, `docs/audits/SYNTRA-BRANCH-PROTECTION-PROPOSAL.md` (new), `docs/audits/SYNTRA-HARDENING-REPORT.md` (§H added), this report |

Not changed: S1–S11 and their record, repository settings, package name, CLI, `.syntra/`, catalog
structure, identifiers.

## 4. CI evidence (GitHub, commit `b74ceb4`)

| Workflow | Run | Event | Result | Jobs |
|---|---|---|---|---|
| CI | 47681810554 | push | success | 8/8 success: `test (ubuntu-latest, node 20/22/24)`, `test (macos-latest, node 20/24)`, `test (windows-latest, node 20/22/24)`. macOS with Node 22 is excluded by the matrix (runner availability) |
| Templates | 47681810612 | push | success | 7/7 success (§8) |

On the Ubuntu / Node 22 job every step passed: install without scripts, typecheck, lint,
`test:coverage`, catalog, and `npm audit --audit-level=high`. Coverage there was Statements 90.66%
and Branches 80.76%. The audit still listed the low minimatch advisory, which is fixed on this branch
(PM-07).

### Pull request #4 (this round, head `642069e`, merged as `1187b64`)

| Workflow | Run | Event | Result | Jobs |
|---|---|---|---|---|
| CI | 47733776941 | pull_request | success | 9/9 success: the 8 `test (…)` jobs above and `isolation (ubuntu-22.04, bubblewrap)` |
| CI | 47734679056 | push (merge commit `1187b64` on `main`) | success | 9/9 success, the same jobs |

- The release-approval tests create temporary git repositories. They pass on Windows, macOS and
  Ubuntu with Node 20, 22 and 24.
- `isolation (ubuntu-22.04, bubblewrap)`, its first run: runner image `ubuntu-22.04` 20261129.378.1
  (x86_64), bubblewrap 0.6.1 from the Ubuntu archive, Node.js 22.23.5, no change to the runner's
  security settings.
  - The step that requires a working sandbox reported `restricted` SUPPORTED.
  - The isolation tests: 41 passed, 2 skipped. 10b PASS; 10c the stated difference.
  - The kernel version is not printed by the job.
- A `pull_request` run is review evidence, not release evidence: the release gate accepts only a
  `push` or `workflow_dispatch` run on the release candidate (13 §2).

## 5. Test evidence (local, after all code commits)

Run on the committed tree (`3887056`, working tree clean before and after) from a clean
`npm ci --ignore-scripts`, one run each, on macOS.

| Command | Result |
|---|---|
| Marker scan before install and run | PASS: no match |
| `npm ci --ignore-scripts` | PASS (exit 0) |
| `npm run build` | PASS |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS (0 warnings) |
| `npm test` | PASS: 117 files, 1784 passed, 2 skipped (the Linux-only variants) |
| `npm run test:coverage` | PASS: Statements 90.77%, Branches 80.93%, Functions 94.12%, Lines 94.11% (after the hardening round: 90.75 / 80.87 / 94.06 / 94.11) |
| `npm run catalog:validate` | PASS: 0 errors |
| `npm run release:check` | NOT_READY, exit 1, as intended: 14 of 15 gates PASS; `ci-run` NOT_VERIFIED and all 8 approvals MISSING, because no `releases/2.1.1.json` exists. `npm publish` would stop here |
| `npm audit` | PASS: 0 vulnerabilities |
| `npm pack --dry-run --ignore-scripts` | PASS: 1335 files, 1.3 MB packed, 5.3 MB unpacked; `releases/` is not published |
| Linux (Debian 12 VM), `scripts/verify-linux-isolation-vm.sh` | PASS: isolation 73 pass, 2 skipped (the macOS-only variants); full suite 1769 pass, 17 skipped |

## 6. Release gate behaviour

`npm run release:check` now reports three parts: automated gates, owner approvals for
`releases/<version>.json`, and a one-line note that the earlier sign-off is history. READY needs every
gate PASS, every approval valid and a clean working tree. `prepublishOnly` still runs it, and a test
pins both scripts.

| Required behaviour | Test (in `release-approval.test.ts` unless noted) | Result |
|---|---|---|
| Sign-off of an old version is not valid for a new one | "should block 2.0.1 when only the 2.0.0 record exists"; "…a record filed under the new version that approves the old one" | PASS |
| Missing owner approval blocks publishing | "should name the missing item and its owner"; placeholders, duplicates, unknown items, backdated and future-dated approvals | PASS |
| Missing CI evidence blocks publishing | "should block without a CI run in the record"; another commit, a pull request run, an unfinished or failed run, a cancelled job, no jobs; GitHub unreachable gives NOT_VERIFIED, which blocks | PASS |
| Missing release notes block publishing | "should block a version without a CHANGELOG section or with an empty one" | PASS |
| Right version, evidence and approvals give READY | "should be READY with every gate PASS and every owner approval for this candidate" | PASS |
| Historical checkboxes cannot pass the gate | "should stay NOT_READY with every historical box ticked and no approval record"; `release-check.test.ts`: every local gate PASS and a ticked S1 is still NOT_READY | PASS |
| The approval is for this commit | Code changed after the candidate, a candidate outside the history, uncommitted changes | PASS |
| Docs and code list the same items | "should list exactly the required items in the release checklist" | PASS |

The required items are fixed in code, so they cannot be dropped by editing the record:

- `version`
- `release-notes`
- `ci`
- `security`
- `isolation`
- `host-delivery`
- `evaluation`
- `support-window`

Their owners are listed in [13 §2](../v2/13-release-checklist.md#2-owner-approval-for-each-release).
Nothing was approved by this round.

Limits:

- The record is as strong as the review of the pull request that adds it (PM-03, PM-04).
- `--ignore-scripts` and tarball publishing skip `prepublishOnly` (PM-02).
- Time checks use the commit time recorded by git, which its author can set.

## 7. Linux isolation status

| Environment | Result |
|---|---|
| Ubuntu 24.04 VM (colima, kernel 6.8), no AppArmor profile for bwrap | Refused, fail closed (`setting up uid map: Permission denied`); nothing started. No profile was added and no restriction was lowered |
| Debian 12 VM (lima, kernel 6.1.0-53 aarch64), default settings (`kernel.unprivileged_userns_clone=1`, AppArmor enabled), bubblewrap 0.8.0, unprivileged user, no container | `isolation check`: `restricted` SUPPORTED. Security tests 24 pass, 2 skipped (macOS-only variants of 6 and 10c) |
| GitHub runner `ubuntu-22.04` (x86_64), bubblewrap 0.6.1, CI run 47733776941 on PR #4 | `restricted` SUPPORTED. Isolation tests 41 pass, 2 skipped; 10b PASS; 10c the stated difference |

What the Debian run covers, by test in `tests/security/runtime-isolation.test.ts`:

| Area | Tests | Result |
|---|---|---|
| Capability detection, fail closed | `isolation check`; refusing `isolated`; refusing a domain allowlist before start; the Ubuntu refusal above | PASS |
| Protected paths | 1–3 (key, SSH key, cloud credentials hidden) | PASS |
| Read-only mounts | 4, 5 (read and write outside / inside), 10 (runtime state read-only) | PASS |
| Paths existing at launch | 10b (git hooks, `.git/config`, `.claude/settings.json`) | PASS |
| Paths created after launch | 10c: a file missing at launch can be created (PM-05) | Stated difference confirmed |
| Process lifecycle | 7 (children stay inside), 11 (no signal to outside processes), 12 (no process left after normal end, timeout, cancellation, Ctrl-C), 12b (double fork stays inside) | PASS |
| Program run from scratch | 6: allowed inside the sandbox | Stated difference |
| Network | deny-all blocks, allow-all allows | PASS |
| Environment exposure | only allowlisted variables reach the sandbox | PASS (model API keys are on the allowlist by design) |

Reproduce: `scripts/verify-linux-isolation-vm.sh` (lima, Debian 12), or
`scripts/verify-linux-isolation.sh` on a Docker host (`--fail-closed` for a host that blocks bwrap).

Matrix still to verify:

| Target | Why | Status |
|---|---|---|
| x86_64 | Only the Ubuntu 22.04 runner so far | PASS on the GitHub runner (CI run 47733776941); other x86_64 distributions NOT_VERIFIED |
| Ubuntu 22.04 (GitHub runner) | The new CI job, run on every pull request and push | PASS (CI run 47733776941) |
| Ubuntu 24.04 with an administrator's bwrap profile | The common desktop case | Verified in the earlier round with a temporary profile; not this round |
| Fedora (SELinux) | Different MAC system | NOT_VERIFIED |
| Real Claude Code / Codex under bubblewrap | Needs signed-in hosts | NOT_VERIFIED |

## 8. Template verification matrix

From the `Templates` run 47681810612 on `b74ceb4` (evidence artifacts `evidence-<id>`: Linux x64,
Node.js 22.23.5). Install uses `--ignore-scripts`. N/A means the template has no such step.

| Template | Install | Typecheck | Build | Unit tests | Lint | Dependency audit | Native build | Overall |
|---|---|---|---|---|---|---|---|---|
| `tpl.backend.express` | PASS (+ `prisma generate`) | PASS | PASS (`tsc`) | NOT_VERIFIED (has `test`) | NOT_VERIFIED | NOT_VERIFIED | N/A | PARTIAL |
| `tpl.backend.nestjs` | PASS (+ `prisma generate`) | PASS | PASS (`nest build`) | NOT_VERIFIED (has `test`, `test:e2e`) | NOT_VERIFIED | NOT_VERIFIED | N/A | PARTIAL |
| `tpl.frontend.nextjs` | PASS | PASS | PASS (`next build`) | N/A (no test script) | NOT_VERIFIED | NOT_VERIFIED | N/A | PARTIAL |
| `tpl.frontend.vite` | PASS | PASS | PASS (`vite build`) | NOT_VERIFIED (has `test`) | NOT_VERIFIED | NOT_VERIFIED | N/A | PARTIAL |
| `tpl.fullstack.nextjs-trpc` | PASS (+ `prisma generate`) | PASS | PASS (`next build`) | N/A (no test script) | NOT_VERIFIED | NOT_VERIFIED | N/A | PARTIAL |
| `tpl.mobile.expo` | PASS | PASS | NOT_VERIFIED (no JavaScript bundle) | NOT_VERIFIED (has `test`) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED (iOS, Android) | PARTIAL |
| `tpl.mobile.react-native-cli` | PASS | PASS | NOT_VERIFIED (no JavaScript bundle) | NOT_VERIFIED (has `test`) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED (iOS, Android) | PARTIAL |

For Expo and React Native, `tsc --noEmit` checks types only. It says nothing about Metro bundling,
native modules, Gradle, Xcode or CocoaPods, and native modules that need install scripts were not run.

What each template would need, without forcing one command on all:

- **Backends and Vite:** their own `test` script with `--ignore-scripts` (Linux, no service).
- **Next.js templates:** `next lint`.
- **All:** `npm audit --audit-level=high` reported, not failing, at first.
- **Mobile:** an Android debug build on Linux and an iOS build on macOS, as a separate, slower
  workflow, since native builds run install scripts and need a reviewed dependency set first.

None of these was added: each needs a run to prove it, and running template dependencies locally is
outside this round.

## 9. Remaining risks

1. **Publishing.** No owner approval exists, so publishing is blocked by design. `--ignore-scripts` and
   tarball publishing skip the check (PM-02).
2. **Review.** One maintainer; `main` requires no approval or checks (PM-03, PM-04).
3. **Linux.** A host configuration file missing at launch can be created (PM-05). There is no seccomp
   filter, and programs written to the workspace can run. Tested on two aarch64 kernels and one x86_64 CI runner.
4. **Same OS account under `restricted`.** Model API keys reach the sandbox, and the network is allowed
   by default. On macOS, Keychain reachability is NOT_VERIFIED.
5. **The policy hook** protects only when the host runs it. It is a guard rail, not a boundary.
6. **Templates** are verified for install, types and build only (§8).
7. **CI on `main` after the merge.** PR #4 was green (run 47733776941), and so is the merge commit
   `1187b64` (`push` run 47734679056, 9/9 jobs), Windows and the Linux isolation job included.

## 10. Owner decisions

1. **Approve or not, per release.** For the next version, each owner in 13 §2 fills in
   `releases/<version>.json` in a reviewed pull request. Nothing was signed here.
2. **Branch protection.** Choose option 1 or 2 of the
   [proposal](SYNTRA-BRANCH-PROTECTION-PROPOSAL.md#3-the-one-maintainer-constraint) and apply it.
3. **Publishing path.** npm trusted publishing from CI, or 2FA on publish (PM-02).
4. **1.x support window.** Confirm or withdraw the 2027-05-25 promise after ADR-031 (PM-08).
5. **Repository security settings.**
   - Enable private vulnerability reporting, then update `SECURITY.md`.
   - Name CODEOWNERS.
   - Decide on Dependabot security updates.
6. **Linux follow-up.** Approve the post-run check for host configuration created during a run (PM-05).
   Decide whether x86_64 and Fedora must be verified before any claim beyond PARTIAL.
7. **Template checks.** Approve the per-template additions of §8, starting with unit tests for the
   backends and Vite.
8. **This branch.** Merged by the owner as `1187b64`; CI on `main` is green (run 47734679056).

## 11. Product readiness

**Technical Preview.**

The evidence improved:

- CI is green on GitHub for the merged commit;
- the release gate can no longer pass on stale sign-off;
- Linux isolation is verified on a second kernel and on an x86_64 CI runner;
- the templates have real CI evidence.

Not enough for Private Beta:

- no independent security review;
- no owner approval for any version under the new gate;
- branch protection without reviews or required checks;
- real hosts under isolation NOT_VERIFIED;
- template checks partial;
- a green CI run on `main` is evidence for a release candidate, not an approval of it.
