# Syntra Private Beta readiness (2026-12-07)

| Field | Value |
|---|---|
| Repository | `nguyenduyhoang35/syntra`, package `create-syntra@2.1.1` (not published from this round) |
| Baseline | `main` at `97d0c10` (merge of PR #5, after PR #4 at `1187b64`) |
| Final commit | The commit that adds this report, on `36505b9`, on the local branch `hardening/private-beta-readiness`. **Not pushed**: no pull request, merge, release, publish, dist-tag or settings change |
| Machines | macOS 26.2 (local, Node.js 24.21.0); Debian 12 VM under lima (aarch64, Node.js 24.23.0); GitHub-hosted runners (CI of `main`) |
| Who | An AI agent (Claude Code). This is **not** a security review, a release approval or a sign-off |

Status words are used only as follows: PASS (checked, passed), FAIL (checked, failed), PARTIAL (part
checked, the rest NOT_VERIFIED), BLOCKED (could not be checked for a stated reason), PENDING (started,
no result yet), NOT_VERIFIED (not checked). Finding states: FIXED, OPEN (owner), RESIDUAL (accepted,
stated limit).

## 1. Executive summary

- **Release gate (P0).** Seven ways to get `release:check` to READY without a valid approval are now
  closed, each with a test that fails without the fix (§4, PB-01 to PB-07). The remaining bypass is
  outside code: whoever holds an npm token can publish with `--ignore-scripts` or from a tarball. A
  publish workflow for npm trusted publishing is added; it publishes nothing until the owner configures
  npm (PB-08).
- **Branch protection (P1).** `main` still requires no checks and no approval. PR #5 was merged 24
  seconds after its CI run started, while the run was in progress (PB-09). The run later passed; the
  gap is the rule, not that merge.
- **Runtime isolation (P1).** An isolated Claude Code received `OPENAI_*` and an isolated Codex
  received `ANTHROPIC_*`; each host now gets only its own model settings (PB-10). With the network
  allowed, a program in the sandbox can still send the host's own key anywhere; this is stated, not
  fixed (PB-11).
- **CI on `main` (`97d0c10`).** PASS: `CI` push run 47735767822, 9/9 jobs (Ubuntu, macOS, Windows;
  Node 20, 22, 24; Linux isolation on x86_64). Templates: last run on `b74ceb4`, PASS 7/7; template
  files have not changed since. CI for this round's commits: PENDING (not pushed).
- **Templates (P1).** Install, typecheck and build PASS in CI; unit tests, lint, audit, native builds
  and runtime smoke tests NOT_VERIFIED. All seven stay `experimental`, security `unreviewed`.
- **Local gates on the final commit:** install, build, typecheck, lint, tests (1,801 passed, 2 skipped), coverage (90.79% / 80.97% / 94.14% / 94.13%), catalog, audit (0 vulnerabilities) and pack PASS; `release:check` NOT_READY as intended (16/17 gates PASS, no approval record).

Verdict: **TECHNICAL PREVIEW** (§12). The code-side blockers found in this round are fixed; what
separates Syntra from a Private Beta is owner configuration, an independent review and real-host
evidence, none of which an agent can supply.

## 2. Baseline and final commit

| | Commit | Evidence |
|---|---|---|
| Baseline | `97d0c10` (`main`) | CI push run 47735767822: success, 9/9 jobs |
| Round commits | `2d4ed84` release gate and publish workflow; `b8f521d` isolation credentials; `36505b9` template status text and changelog; then the commit that adds this report | Local only |
| Final | This report's commit (documentation only, on `36505b9`) | Local gates §6 ran on `36505b9`; CI PENDING |

## 3. Changes made

| Area | Change | Files |
|---|---|---|
| Release gate | Record read from `HEAD`, not the disk; approval role must be the item's owner; role names and generic words refused as approvers; impossible times refused; renames seen as deletions; CI run bound to `.github/workflows/ci.yml` and this repository; separation of duties reported, one approver for several roles needs `singleApproverNote` | `src/app/release-approval.ts`, `catalog/schemas/release-approval.schema.json` |
| Release gate | New gates `package-committed` (published files outside `dist/` tracked in git) and `version` (`package-lock.json` agrees); report schema gains `approvers`, `separationOfDuties`, `singleApproverNote` | `src/app/release-check.ts`, `catalog/schemas/release-check.schema.json` |
| Publish path | `.github/workflows/release.yml`: manual, `main` only, environment `npm-release`, `npm ci --ignore-scripts`, `release:check`, `npm publish --provenance` | `.github/workflows/release.yml` |
| Supply chain | Tests: every action pinned to a commit, top-level token read-only or none, no stored secrets, OIDC only in the release workflow, release steps in order | `tests/security/workflows.test.ts` |
| Isolation | Model settings per host (`ANTHROPIC_*`, `CLAUDE_*` for Claude Code; `OPENAI_*`, `CODEX_*` for Codex); guide states the exfiltration limit | `src/app/isolation.ts`, `docs/guides/runtime-isolation.md` |
| Templates | The seven template pages said "the registry does not build or test templates"; they now say what CI checks and what it does not | `foundations/templates/*.md` |
| Docs | Release checklist §2 (new refusals), §3 (publish path, what enforces each control, owner steps), history moved to §4; CHANGELOG | `docs/v2/13-release-checklist.md`, `CHANGELOG.md` |

Tests added: 10 in `tests/unit/app/release-approval.test.ts`, 6 in `tests/security/workflows.test.ts`,
1 in `tests/unit/app/isolation.test.ts`, 1 assertion in `tests/security/runtime-isolation.test.ts`. No
test was removed or weakened; coverage thresholds are unchanged.

## 4. Findings

### P0: release gate and publish path

| ID | Finding | Evidence | Status |
|---|---|---|---|
| PB-01 | The record was read from the disk. An uncommitted record, with `status.showUntrackedFiles=no` so the tree looked clean and the candidate equal to `HEAD`, gave READY without any commit or review | Test "should ignore a record that is only on disk, even when git is told to hide untracked files" | FIXED |
| PB-02 | The approval's `role` was not compared with the item's owner: a Maintainer could approve a Product Owner item | Test "should refuse an approval given under another role, or by a role instead of a person" | FIXED |
| PB-03 | A time matching the schema pattern but not a date (`2026-12-32T10:00:00Z`) parsed to NaN, so both time checks passed | Test "should refuse a time that matches the pattern but is not a real date" | FIXED |
| PB-04 | `git diff --name-only` detects renames: renaming any file to `releases/<version>.json` hid its deletion from the "nothing else changed" check | Test "should see a file deleted by renaming it to the record path"; it fails with `--no-renames` removed (checked) | FIXED |
| PB-05 | The CI run was matched by workflow name only: any workflow file named `CI` (for example one with a single green job) counted, and so did a run from another repository | Test "should refuse a CI run from another workflow file named CI, or from another repository"; the API's `path` and `head_repository` read on run 47734679056 | FIXED |
| PB-06 | One person could approve every role and nothing showed it | Test "should not let one person approve every role silently, and should show it when stated" | FIXED (made visible). RESIDUAL: code cannot stop one person writing every name (§8) |
| PB-07 | npm packs files that git ignores (`build/`, `tmp/`, `*.log` under `templates/`, `catalog/`, `foundations/`); the clean-tree check cannot see them, so unreviewed files could ship. The lockfile version was not checked | Tests "should block a published file that git does not track…" and "should block a lockfile that names another version"; the current package has 0 untracked files of 1,335 | FIXED |
| PB-08 | `prepublishOnly` does not run for `npm publish --ignore-scripts`, a tarball, or a copy without the script | npm lifecycle behaviour; [13 §3](../v2/13-release-checklist.md#3-publish-path-and-what-enforces-each-control) | PARTIAL: publish workflow added and tested; OPEN (owner): npm trusted publisher, "disallow tokens", environment reviewers |
| PB-09 | `main` requires no status checks and no approval. PR #5 was merged at 02:27:48Z; its CI run 47735721212 was created at 02:27:24Z and still running | `rulesets/28852064`; `pulls/5.merged_at`; run 47735721212 | OPEN (owner): [proposal](SYNTRA-BRANCH-PROTECTION-PROPOSAL.md) |

### P1: CI, isolation, templates

| ID | Finding | Evidence | Status |
|---|---|---|---|
| PB-10 | Under `restricted`, Claude Code received `OPENAI_*` and Codex `ANTHROPIC_*` | Test "should give each host only its own model credentials"; sandbox test checks `ANTHROPIC_API_KEY` does not reach a Codex launch | FIXED |
| PB-11 | With the network allowed (default; real hosts need the model API), a program the agent runs can read the host's key and project files and send them anywhere | `src/app/isolation.ts` passes the host's key by design; no domain allowlist (refused before start) | RESIDUAL, now stated in the guide |
| PB-12 | Linux: a host configuration file that does not exist at launch can be created in the sandbox (10c) | Debian 12 and Ubuntu 22.04 CI runs | RESIDUAL (from PM-05) |
| PB-13 | No independent security review of the policy hook, isolation or foundation code; every template and 22 standards record security `unreviewed` | Manifests; `select.ts` prints the caution | OPEN (owner) |
| PB-14 | Templates: unit tests, lint, dependency audit, native builds and runtime smoke not run | §9 | NOT_VERIFIED |
| PB-15 | Real Claude Code and Codex under isolation; a signed-in Codex run; macOS Keychain reachability under Seatbelt | No signed-in hosts in this environment | NOT_VERIFIED |
| PB-16 | Private vulnerability reporting disabled; Dependabot security updates disabled; repository setting "require SHA pinning" off (all workflows pin, and a test now enforces it) | `repos/…/private-vulnerability-reporting`, `security_and_analysis`, `actions/permissions` | OPEN (owner) |

### P2: product and supply chain

| ID | Finding | Evidence | Status |
|---|---|---|---|
| PB-17 | Template pages said the registry does not build or test templates, while CI does install, typecheck and build them | `foundations/templates/*.md` | FIXED |
| PB-18 | No effectiveness evidence: the benchmark comparing agents with and without Syntra has not run on real hosts; routing figures are development-set figures | README "Status and known limitations" | NOT_VERIFIED |
| PB-19 | Lockfile: 212 packages, all from `registry.npmjs.org` with integrity; one install script (`fsevents`, optional, macOS); CI and the publish workflow install with `--ignore-scripts`; `npm audit`: 0 vulnerabilities | `package-lock.json` | PASS |

### P3

| ID | Finding | Status |
|---|---|---|
| PB-20 | `UNLICENSED` is classified "review", not "deny". It grants no rights; the tested policy leaves it to a person | OPEN (owner decision); no change |
| PB-21 | Several catalog skills describe their output as "production-ready" or "enterprise-grade". These describe the code the skill helps write, not Syntra; changing trigger text would move the routing baseline | No change |

## 5. Evidence by area

- **Release gate:** `tests/unit/app/release-approval.test.ts` (29 tests), `tests/unit/app/release-check.test.ts`.
  Mutation check: with `--no-renames` removed, the rename test fails (1 failed).
- **Workflows:** `tests/security/workflows.test.ts` reads `.github/workflows/*.yml`.
- **CI of `main`:** run 47735767822 (push, `97d0c10`): 9/9 success. Run 47734679056 (push, `1187b64`):
  9/9. Templates run 47681810612 (push, `b74ceb4`): 7/7; `git diff b74ceb4..HEAD -- templates/` is empty.
- **GitHub settings (read only, 2026-12-07):** ruleset `bao-ve-main` blocks deletion, force push and
  creation, requires a pull request with 0 approvals, an empty required-checks list, no stale-review
  dismissal, no last-push approval; Actions default token `read`, Actions cannot approve pull requests,
  all actions allowed; no environments; secret scanning and push protection enabled.

## 6. Test matrix and results

Local, on `36505b9` (the last code commit), clean tree before and after, from `npm ci --ignore-scripts`:

| Step | Result |
|---|---|
| `npm ci --ignore-scripts` | PASS |
| `npm run build`, `typecheck`, `lint` | PASS |
| `npm test` | PASS: 118 files, 1,801 passed, 2 skipped (Linux-only variants) |
| `npm run test:coverage` | PASS: statements 90.79%, branches 80.97%, functions 94.14%, lines 94.13% (thresholds 80%) |
| `npm run catalog:validate` | PASS |
| `npm run release:check` | NOT_READY, exit 1, as intended: 16 of 17 gates PASS (including the new `package-committed` and `version`); `ci-run` NOT_VERIFIED because no `releases/2.1.1.json` exists; no approvals |
| `npm audit` | PASS: 0 vulnerabilities |
| `npm pack --dry-run --ignore-scripts` | PASS: 1,335 files, 1.3 MB packed, 5.3 MB unpacked |

Platforms:

| Platform | What ran | Result |
|---|---|---|
| macOS 26.2 (Seatbelt), Node 24 | Full suite, including the Seatbelt security tests | PASS (1,801 passed, 2 skipped) |
| Debian 12 VM, aarch64, bubblewrap 0.8.0 | `scripts/verify-linux-isolation-vm.sh` on this round's code (`36505b9`), kernel 6.1.0-53, default settings, unprivileged user, no container: `isolation check`, isolation tests, full suite | PASS: `restricted` SUPPORTED; isolation 73 passed, 2 skipped (macOS-only); full suite 1,786 passed, 17 skipped; 10b PASS, 10c the stated difference; the environment test (no other host's key) PASS |
| Ubuntu 22.04 x86_64 (GitHub runner), bubblewrap 0.6.1 | Isolation job on `main` `97d0c10` (run 47735767822) | PASS (baseline code; this round's change PENDING) |
| Ubuntu 24.04 | Without a bwrap AppArmor profile: refused, fail closed (earlier round). No profile was added this round | PASS (fail closed); sandbox NOT_VERIFIED this round |
| Fedora (SELinux) | No environment | NOT_VERIFIED |
| Windows | CI unit tests on `main` (Node 20, 22, 24); isolation is not supported on Windows | PASS (tests); isolation UNSUPPORTED by design |
| This round's commits on GitHub | Not pushed | PENDING |

## 7. Security limitations

1. **The policy hook is a guard rail, not a boundary.** It sees the host's tool calls only; a program
   the agent runs is outside it unless runtime isolation is used.
2. **Host permission systems** (Claude Code and Codex approvals) are the hosts' own and are not
   verified by Syntra.
3. **OS sandbox (`restricted`)** runs under the same OS account. Protected paths are hidden or denied;
   the host's model key is inside; the network is allowed by default, so data can leave (PB-11). No
   seccomp on Linux; programs written to the workspace can run there; 10c on Linux (PB-12).
4. **Isolation profile `isolated`** (separate account) is not implemented; asking for it fails before
   start.
5. **Process cleanup:** children, timeouts, cancellation and Ctrl-C are tested on macOS and Linux; a
   fast double fork can outlive the run on macOS (confined); Linux ends it with the pid namespace.
6. **Not verified:** real hosts under isolation, macOS Keychain reachability, Fedora, x86_64 desktops.

## 8. Release governance assessment

| Control | Enforced by | Strength now |
|---|---|---|
| Approval bound to version, dist-tag, candidate, CI run; no late changes; real people, roles and times | Code (`release:check`) | PASS: adversarial tests §4 |
| Publishing only after the check | `prepublishOnly` (code) for a plain `npm publish`; the publish workflow | PARTIAL until npm trusted publishing and "disallow tokens" are set (PB-08) |
| Review of the record and code | GitHub ruleset | Weak: 0 approvals, no required checks (PB-09) |
| Separation of duties | Honesty, made visible by the report (`NOT_MET` + note) | Weak with one maintainer; cannot be enforced by code |
| Who approves a workflow publish | GitHub environment `npm-release` | Not configured (no environments exist) |

A maintainer with admin rights on GitHub and npm can still change the code, write every approval and
publish. The gate makes that visible and slower; only a second person with review rights, and npm
settings, make it hard.

## 9. Template verification matrix

From the `Templates` run 47681810612 (Linux x64, Node 22). Provenance: first-party (`templates/<dir>`
in this repository), manifest confidence 0.6. License of each template: MIT; dependency licenses from
the manifests.

| Template | Dependency licenses | Install (no scripts) | Typecheck | Build | Unit tests | Lint | Audit | Native build | Runtime smoke | Overall |
|---|---|---|---|---|---|---|---|---|---|---|
| `tpl.backend.express` | MIT, Apache-2.0 | PASS (+ `prisma generate`) | PASS | PASS (`tsc`) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | N/A | NOT_VERIFIED | PARTIAL |
| `tpl.backend.nestjs` | MIT, Apache-2.0, BSD-2-Clause | PASS (+ `prisma generate`) | PASS | PASS (`nest build`) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | N/A | NOT_VERIFIED | PARTIAL |
| `tpl.frontend.nextjs` | MIT, Apache-2.0 | PASS | PASS | PASS (`next build`) | N/A (no test script) | NOT_VERIFIED | NOT_VERIFIED | N/A | NOT_VERIFIED | PARTIAL |
| `tpl.frontend.vite` | MIT, Apache-2.0 | PASS | PASS | PASS (`vite build`) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | N/A | NOT_VERIFIED | PARTIAL |
| `tpl.fullstack.nextjs-trpc` | MIT, Apache-2.0, ISC | PASS (+ `prisma generate`) | PASS | PASS (`next build`) | N/A (no test script) | NOT_VERIFIED | NOT_VERIFIED | N/A | NOT_VERIFIED | PARTIAL |
| `tpl.mobile.expo` | MIT, ISC, BSD, Apache-2.0 | PASS | PASS | NOT_VERIFIED (no JS bundle) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | PARTIAL |
| `tpl.mobile.react-native-cli` | MIT, ISC, BSD, Apache-2.0 | PASS | PASS | NOT_VERIFIED (no JS bundle) | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | PARTIAL |

Every template manifest records lifecycle `experimental`, security `unreviewed`, quality
`unverified`. None is labelled verified or production-ready. The foundation registry refuses security
`reviewed` without a reviewer, date and evidence, and `foundation select` prints "no independent
security review recorded" for unreviewed entries. SPDX: `OR` takes the least restrictive branch, `AND`
the most restrictive; probes in this round (`MIT OR SSPL-1.0` allow, `MIT AND GPL-3.0-only` deny,
`BUSL-1.1` deny, invalid or unknown expressions review) match the documented policy.

## 10. Product capability matrix

Positioning stays: configuration and guard rails for Claude Code and Codex (an AI coding agent
engineering platform), not an autonomous multi-agent system.

| Capability | What it really is | Evidence | Status |
|---|---|---|---|
| `setup`, `diff`, `update`, `doctor`, `rollback` | Working code: installs native host files from the catalog, shows diffs, backs up, restores byte for byte | Unit, installer, e2e tests (`fresh-install`, `setup`) | PASS (tests); onboarding with real users NOT_VERIFIED |
| Claude Code adapter | Working code generating `.claude/` | Golden tests; delivery checked with Claude Code 2.1.332 (earlier round) | PARTIAL |
| Codex adapter | Working code generating `AGENTS.md`, `.agents/`, `.codex/` | Golden tests; Codex 0.172.0 start, failure, timeout, cancel; no signed-in run | PARTIAL |
| Catalog, language packs, catalog packs | Rules, skills, agents: instructions for the host, validated by schema; packs checked, pinned, approved per machine | Catalog validation; pack tests | PASS (structure); effect on agent behaviour NOT_VERIFIED |
| Policy hook | Guard rail over host tool calls | e2e `policy-hook`; security tests | PASS as a guard rail; not a boundary |
| Quality gates, regression gates | Working code running the project's own tools and recording evidence | Fixture tests per tool | PARTIAL: real toolchains not all exercised |
| Planner, runs, task engine | Preview: plans and runs with signed evidence, delivery to a host | e2e `plan`, `run`, `host-flow` | Prototype (preview); real-host delivery PARTIAL |
| Spec Core, Design Core | Preview: specification and design workflows producing files and checks | e2e workflow tests | Prototype (preview) |
| Context Intelligence, repo intelligence, memory | Preview: static import graph, context packs, decisions | Unit and e2e tests | Prototype (preview) |
| Engineering Foundation | Registry of standards and source with license, provenance and evidence | Foundation tests; evidence files | PARTIAL: security unreviewed |
| Runtime isolation | OS sandbox, `restricted` only | §6 | PARTIAL (preview) |
| Benchmark, routing evaluation | Harness built; figures from a development set | Benchmark tests | NOT_VERIFIED on real hosts |
| Release governance | Code gate plus owner records | §4, §8 | PASS in code; owner settings OPEN |

Overlap worth watching: Spec Core, Design Core, context, memory and handoff all write project
knowledge for the agent; together they are a large surface of preview features with no measured
effect yet.

## 11. Owner decisions

1. **Branch protection** (PB-09): apply the required checks now (option 2 of the
   [proposal](SYNTRA-BRANCH-PROTECTION-PROPOSAL.md)); add a second reviewer, then require one
   approval (option 1). Why: merges can happen while CI is still running. Add the new job
   `isolation (ubuntu-22.04, bubblewrap)` to the required list.
2. **npm publish path** (PB-08): follow [13 §3](../v2/13-release-checklist.md#3-publish-path-and-what-enforces-each-control):
   environment `npm-release` with reviewers, npm trusted publisher for `release.yml`, "require 2FA and
   disallow tokens", revoke tokens. Why: otherwise any token holder can skip the gate.
3. **Security review** (PB-13): an independent review of the policy hook, isolation and foundation
   RBAC code before inviting users who will run untrusted agents. Why: everything security-relevant is
   self-reviewed.
4. **Repository settings** (PB-16): enable private vulnerability reporting (then update `SECURITY.md`),
   Dependabot security updates, and "require SHA pinning" for Actions.
5. **Approvals per release:** each owner fills in `releases/<version>.json`; with one maintainer, use
   `singleApproverNote` and say so in the release notes.
6. **Beta scope:** limit the first users to `setup`/`diff`/`update`/`doctor`/`rollback`/`gates`, and
   tell them which features are preview (§10) and that isolation is a preview.
7. **Template and Linux follow-ups:** template unit tests and lint in CI (PB-14); the post-run check
   for Linux 10c (PB-12); `UNLICENSED` policy (PB-20).
8. **This branch:** review `hardening/private-beta-readiness` and decide whether to push it; its CI is
   PENDING until then.

## 12. Readiness verdict

**TECHNICAL PREVIEW.**

Done in this round: the release gate no longer accepts the bypasses found (PB-01 to PB-07), the
isolation credential leak between hosts is fixed (PB-10), and every remaining gap is stated with its
owner.

Not yet enough for a Private Beta, even with conditions:

- `main` accepts merges without CI or review (PB-09), and the npm path can skip the gate (PB-08);
- no independent security review (PB-13), and private vulnerability reporting is off (PB-16);
- real hosts under isolation, a signed-in Codex run and any effectiveness figure are NOT_VERIFIED
  (PB-15, PB-18);
- this round's code has not run in CI (PENDING).

To invite a first group safely: do owner decisions 1–4, push this branch and see CI pass, then a
**PRIVATE BETA READY WITH CONDITIONS** verdict becomes defensible for the scope in decision 6.
