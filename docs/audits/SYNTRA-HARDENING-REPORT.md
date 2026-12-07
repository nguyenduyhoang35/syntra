# Syntra hardening report (2026-12-07)

| Field | Value |
|---|---|
| Repository | `nguyenduyhoang35/syntra`, package `create-syntra@2.1.1` |
| Baseline | `main` at `7b2735b` (merge of PR #2) |
| Branch | `hardening/syntra-audit`, 9 local commits before this report, **not pushed**; no pull request, release, publish or settings change |
| Machine | macOS 26.2 (Darwin 25.2.0), Node.js 24.21.0; Linux checks in a container on the colima VM (kernel 6.8.0-117 aarch64) |
| Who | An AI agent (Claude Code), working locally. This report is **not** a security review or release sign-off |

## A. Executive summary

The P0 is fixed. The SPDX license policy dropped parentheses, so `(MIT OR AGPL-3.0-only) AND
Elastic-2.0` was classified permissive and **allowed**. Expressions are now parsed by
`spdx-expression-parse` 5.0.0 (MIT, source reviewed). Invalid expressions are never allowed.

Five P1 problems were found and fixed in code, each with a test that fails on the previous code:

1. The policy hook failed open: on malformed input or a broken `policies.json` the host ran the
   action unchecked.
2. Claude Code `NotebookEdit` was outside the hook.
3. Path rules could be sidestepped with `..` or a link.
4. Under `--isolation restricted` the agent could write git hooks and host configuration. Git and the
   hosts run these later outside the sandbox, so writing them was a way out.
5. The foundation registry accepted `security: reviewed` and `quality: verified` claims without
   evidence. The bundled data was honest; nothing enforced it.

P2:

- The two release-check FAILs were rule false positives and are fixed.
- CI now pins actions by commit, skips dependency install scripts and runs `npm audit`.
- `SECURITY.md` is added.
- Documentation no longer over-claims the hook or contradicts the code on Linux isolation.

Two governance gaps need the owner and are **not** changed:

- **Stale sign-off (SYN-08).** `release:check` now reports READY, and `prepublishOnly` would allow a
  publish. That rests on sign-offs S1–S11 ticked for earlier releases, which cite deleted documents.
- **Weak branch ruleset (SYN-09).** The ruleset on `main` requires 0 approvals and no status checks.

Readiness: **Technical Preview** (§F).

## B. Findings

Severity: P0 = wrong security decision by default; P1 = a security control that can be bypassed or a
claim that misleads; P2 = hygiene, release or documentation. Status uses FIXED, OPEN (owner),
DEFERRED, BLOCKED.

| ID | Sev | Area / files | Finding and root cause | Fix | Test evidence | Status |
|---|---|---|---|---|---|---|
| SYN-01 | P0 | `src/core/foundation/license.ts` | Regex splitter removed parentheses before splitting on AND/OR. `(MIT OR AGPL-3.0-only) AND Elastic-2.0` became permissive/allow. Invalid input (`MIT OR`, `(MIT`) was classified by its words | Parse with `spdx-expression-parse` 5.0.0 (pinned exactly; MIT; no install scripts; integrity checked by `npm ci` against the lockfile). OR takes the least restrictive branch, AND the most restrictive. A linking exception turns strong copyleft into weak (review); other exceptions keep the base class. LicenseRef, unknown ids and `CC-BY-4.0` are unknown/review. Invalid expressions are unknown/review with "not a valid SPDX expression" | `tests/unit/foundation/core.test.ts`: 54 license cases (both `classifyLicense` and `licenseDecision`), including the P0 case, precedence, WITH, `+`, LicenseRef, empty, unbalanced parentheses, missing operands, bad characters. 27 failed before the fix (RED), all pass after | FIXED |
| SYN-02 | P1 | `src/adapters/hook-runtime/policy-check.ts` | `main()` caught every error and exited 1. Claude Code and Codex treat that as a non-blocking hook error, so the action ran unchecked. Malformed JSON, a payload without the fields the policy reads, or a missing, empty or truncated `policies.json` all became allow | Fail closed: deny (Claude Code) or exit 2 (Codex) with rule `syntra.policy-hook-error`. Payload shape is checked per tool. `policies.json` must be a non-empty list with a mandatory policy. The error text never quotes the payload (it can hold the content being written). Tools the policy does not cover still get no answer, kept distinct from a policy allow | `tests/unit/adapters/policy-hook-fail-closed.test.ts` (37 tests: 19 malformed payloads × 2 hosts, 8 broken policy files, unreadable file, no echo of a secret, allow / deny / not-covered kept distinct). `tests/e2e/policy-hook.test.ts` runs the generated hook as a process | FIXED (behaviour change, in CHANGELOG) |
| SYN-03 | P1 | `src/adapters/claude-code/generate.ts`, hook runtime | The Claude Code matcher was `Bash\|Write\|Edit\|MultiEdit\|Read\|Grep\|Glob`, and `notebook_path`/`new_source` were not parsed. Notebook cells skipped the secret and path rules | `NotebookEdit` is added to the matcher and parsed as a write | Unit test: a private key written to a notebook cell is denied. Golden snapshots changed only in `settings.json` and `policy-check.cjs` | FIXED |
| SYN-04 | P1 | hook runtime `projectPath` | Relative paths were passed through as written; the engine only strips a leading `./`. `src/../.syntra/gates.json` and a link `state → .syntra` did not match `.syntra/**` | Resolve against the real project directory and follow links of the existing part of the path (`realPathLoose`, already in the hook bundle) | 2 tests, RED on the previous hook (checked by running them against it), GREEN now | FIXED |
| SYN-05 | P1 | `src/app/isolation.ts`, `src/isolation/{seatbelt,bubblewrap}.ts`, `src/core/isolation/contracts.ts` | Inside the workspace only `.syntra/` was read-only. A sandboxed agent could write `.git/hooks/*`, `.git/config`, `.claude/settings*.json`, `.claude/hooks`, `.codex/config.toml`, `.codex/hooks*` or `.mcp.json`. Git or the host runs them later outside the sandbox (escape by persistence) | These paths are read-only in the sandbox. Seatbelt also covers paths created later. bubblewrap can only mount paths that exist at launch; this is stated in the capability text and docs. Runtime state gets its own `runtimeState` field, so bwrap no longer creates directories for file paths | `tests/security/runtime-isolation.test.ts` 10b and 10c, real kernel sandbox: **FAIL on the previous code, PASS now on macOS**. Linux: BLOCKED (see §D) | FIXED on macOS; Linux: missing files not protected (stated) |
| SYN-06 | P1 | `README.md`, `README.vi.md`, `docs/guides/runtime-isolation.md`, `docs/v2/05`, `docs/v2/11`, `docs/v2/12` | The README said the hook "checks every shell command and file write" (it sees host tool calls only). Isolation was "macOS only; Linux not supported" while a bubblewrap provider ships. The guide said "Supported" while `isolation check` reports PARTIAL. docs/v2/05 said the hook fails open | EN and VI changed together. The guide separates policy hook, OS sandbox and threat model, and reports platforms as PARTIAL / UNSUPPORTED / NOT_VERIFIED. Linux is described as tested on one kernel only | `tests/docs` (links, generated summary) pass | FIXED |
| SYN-07 | P1 | `src/core/foundation/registry.ts`, `src/app/foundation-registry.ts`, `foundations/schemas/foundation.schema.json` | Nothing refused `security: reviewed` without a reviewer or evidence, or `quality: verified` with missing, failed or stale evidence. Data check: all 37 entries are `unreviewed`; the 8 implementations claiming `verified` have current PASS evidence; the 7 templates say `unverified` | Schema `if/then` and registry rule `E_SECURITY_REVIEW`: `reviewed` needs `reviewedBy`, a parseable `reviewedAt` and `notes`; `known-issues` needs notes. Loader rule `E_QUALITY_CLAIM`: a `verified` implementation or template needs a PASS for its current digest and version. Evidence logic is shared by selection and validation | 3 new tests (core rule, schema, quality claim: missing → pass → stale after an edit). `foundation validate`: 37 entries, 0 errors | FIXED |
| SYN-08 | P1 | `docs/v2/13-release-checklist.md`, `src/app/release-check.ts` | Sign-offs S1–S11 are ticked from earlier releases. They cite documents deleted by ADR-031 (07, 14) and migration paths A–D whose tests were removed. With SYN-10 fixed, `release:check` reports READY, so `prepublishOnly` would let `npm publish` through on the old sign-off | Not changed: ticking or unticking a sign-off is the owner's act | `npm run release:check`: READY, all 14 gates PASS, sign-off read as ticked | OPEN (owner) |
| SYN-09 | P1 | GitHub ruleset `bao-ve-main` (read through the API, not changed) | Active, no bypass actors. It blocks deletion and force-push and requires a pull request, but with **0 required approvals** and **no required status checks**: CI does not gate merges | Not changed (repository settings belong to the owner) | `gh api …/rulesets/28852064` | OPEN (owner) |
| SYN-10 | P2 | `src/app/release-check.ts` | Two FAILs were false positives. (1) `foundations/source/backend.java.api-errors/src/test/java/…` flagged as a development file: implementation tests ship on purpose, because the evidence digest covers them (removing one would make published evidence stale). (2) `dist/core/design/data/uupm.json` flagged as orphaned: tsc copies it from `src/` | Rules accept files inside `foundations/source/<id>/` and JSON copied from `src/`; other development files and orphaned JSON are still flagged | `tests/unit/app/release-check.test.ts` with positive and negative cases | FIXED |
| SYN-11 | P2 | `.github/workflows/ci.yml`, `templates.yml` | Actions pinned to a moving tag (`@v4`). `npm ci` ran dependency install scripts. Checkout left the token in git config. No dependency audit in CI | Pinned to the commit behind `v4.4.0` / `v4.6.2` (resolved through the GitHub API); `npm ci --ignore-scripts`; `persist-credentials: false`; `npm audit --audit-level=high` on one leg | YAML parses; build and tests pass locally after `npm ci --ignore-scripts`. **Not run on GitHub** (nothing pushed) | FIXED, NOT_VERIFIED in CI |
| SYN-12 | P2 | `SECURITY.md`, `CONTRIBUTING.md` | No security policy. GitHub private vulnerability reporting is **disabled** (API: `enabled: false`) | `SECURITY.md` uses the channel CONTRIBUTING already gave (an issue asking for a private contact) and states scope and limits. It does not claim the GitHub feature | — | FIXED; enabling private reporting is OPEN (owner) |
| SYN-13 | P2 | repository | No CODEOWNERS | Not created: owners must not be invented | — | OPEN (owner) |
| SYN-14 | P2 | `package-lock.json` | `npm audit`: 1 low (minimatch 11.0.6–11.0.9, GHSA-3924-r96c-gp9w), dev-only, through typescript-eslint. Production: 0 | Not changed: low and dev-only; a lockfile update needs its own supply-chain review | `npm audit` | DEFERRED |
| SYN-15 | P2 | `foundations/templates/*.yaml`, `docs/guides/engineering-foundation.md` | A template's check covers install (`--ignore-scripts`), typecheck and build only. It runs no unit tests, lint, audit, native build or install scripts; a template PASS could be read as more | Guide states the scope; those checks stay NOT_VERIFIED. Template verification was **not run** here (see §D) | — | FIXED (docs); verification NOT_VERIFIED |
| SYN-16 | P2 | `src/app/catalog-summary.ts`, READMEs | "Agents: 19" next to "9 canonical agents" elsewhere. 9 declare capabilities (the router can pick them); 10 are the former aliases with instructions only. No document calls them autonomous | Generated row: "19 (9 with capabilities the router can pick, 10 with instructions only)" | `tests/docs/readme.test.ts` | FIXED |
| SYN-17 | P2 | `CHANGELOG.md` (Unreleased) | "`context impact` lists every dependent": the built-in graph sees static imports only (the guide already labels items extracted / heuristic / inferred) | Reworded to the dependents the static import graph finds | — | FIXED |
| SYN-18 | P2 | `scripts/verify-linux-isolation.sh` | Ran `npm ci` with install scripts in the test container | `--ignore-scripts` | Script ran (§D) | FIXED |

## C. Changed files

`git diff --stat 7b2735b..HEAD`: 41 files, 813 insertions, 117 deletions (before this report).

| Area | Files |
|---|---|
| License (P0) | `src/core/foundation/license.ts`, `src/types/spdx-expression-parse.d.ts` (new), `package.json`, `package-lock.json`, `tests/unit/foundation/core.test.ts` |
| Policy hook | `src/adapters/hook-runtime/policy-check.ts`, `src/adapters/claude-code/generate.ts`, `tests/unit/adapters/policy-hook-fail-closed.test.ts` (new), `tests/e2e/policy-hook.test.ts`, `tests/golden/adapters.test.ts`, `tests/golden/__snapshots__/{claude-code,codex}.json` |
| Isolation | `src/app/isolation.ts`, `src/core/isolation/contracts.ts`, `src/isolation/seatbelt.ts`, `src/isolation/bubblewrap.ts`, `tests/security/runtime-isolation.test.ts`, `tests/unit/isolation/policy.test.ts`, `tests/unit/app/isolation.test.ts`, `scripts/verify-linux-isolation.sh` |
| Foundation | `src/core/foundation/registry.ts`, `src/app/foundation-registry.ts`, `src/app/foundation.ts`, `foundations/schemas/foundation.schema.json`, `tests/unit/foundation/app.test.ts` |
| Release / CI | `src/app/release-check.ts`, `tests/unit/app/release-check.test.ts`, `.github/workflows/ci.yml`, `.github/workflows/templates.yml`, `SECURITY.md` (new), `CONTRIBUTING.md` |
| Docs | `README.md`, `README.vi.md`, `CHANGELOG.md`, `docs/guides/runtime-isolation.md`, `docs/guides/engineering-foundation.md`, `docs/v2/05-architecture-specification.md`, `docs/v2/11-runtime-threat-model.md`, `docs/v2/12-runtime-isolation-security-report.md`, `docs/v2/20-engineering-foundation.md`, `src/app/catalog-summary.ts`, `docs/audits/SYNTRA-HARDENING-REPORT.md` (new) |

Not changed: the package name, CLI, `.syntra/`, catalog structure, identifiers, the sign-off record,
repository settings.

## D. Verification matrix

Run on 2026-12-07 after the last code commit, from a clean `npm ci --ignore-scripts`. One run each;
logs in the maintainer's working copy, not in the repository.

| Check | Result | Evidence |
|---|---|---|
| `npm ci --ignore-scripts` | PASS | exit 0 |
| `npm run build` | PASS | exit 0 |
| `npm run typecheck` | PASS | exit 0 |
| `npm run lint` (0 warnings) | PASS | exit 0 |
| `npm test` | PASS | 116 files; 1766 passed, 2 skipped (the Linux-only variants of tests 6 and 10c) |
| `npm run test:coverage` | PASS | Statements 90.75%, Branches 80.87%, Functions 94.06%, Lines 94.11% (baseline 90.66 / 80.68 / 94.03 / 94.04) |
| `npm run catalog:validate` | PASS | 0 errors, 0 warnings |
| `npm run release:check` | PASS (gates) | 14/14 gates PASS, report READY. The sign-off part is stale: SYN-08 |
| `npm audit` | PARTIAL | 0 critical, 0 high, 0 moderate, 1 low (dev-only, SYN-14); `--audit-level=high` exit 0 |
| SPDX license tests | PASS | 54 cases in `core.test.ts`; RED before the fix |
| Policy hook security tests | PASS | 37 fail-closed tests, e2e hook process tests, golden snapshots |
| Isolation on macOS (Seatbelt, real kernel) | PASS | `runtime-isolation.test.ts`: 24 passed, including the new 10b and 10c |
| Isolation on Linux (bubblewrap) | BLOCKED | The colima VM has no AppArmor profile for `bwrap` (`setting up uid map: Permission denied`). Every launch was **refused before starting**, which re-confirms fail closed. Tests 1–12, 10b and 10c could not run. Re-adding the profile changes the VM's security settings and was left to the owner |
| Real Claude Code / Codex sessions under isolation | NOT_VERIFIED | Needs signed-in hosts and model quota (no paid model calls in this round) |
| Template verification (`foundation verify --kind template`) | NOT_VERIFIED | Not run locally in this round. The `templates.yml` workflow runs it in CI |
| `npm pack --dry-run --ignore-scripts` | PASS | 1331 files, 1.27 MB; only `.env.example` files; no `src/`, `tests/` or run state |
| CI workflow changes on GitHub | NOT_VERIFIED | Nothing pushed |
| Branch protection | PARTIAL | Ruleset exists and is active; no required approvals or checks (SYN-09) |

## E. Remaining risks

1. **The hook protects only when the host runs it.** If hooks are disabled, the Codex project is not
   trusted, `node` is missing or the hook hits its time limit, no policy applies. Hosts treat a hook
   that cannot start as a non-blocking error. `doctor` checks the files, not that the host runs them.
2. **The policy hook is not a security boundary.** It reads command text and tool input. A program
   the agent runs under the user's account is outside it unless runtime isolation is used.
3. **Same OS account under `restricted`.** There is no identity separation, and `isolated` is refused.
   On macOS the security daemon is not closed: Keychain items readable by any program may be
   reachable (NOT_VERIFIED). Closing it would also cut the host off from its sign-in.
4. **Linux bubblewrap:**
   - a git hook or host settings file that does not exist at launch can be created;
   - programs written to the workspace or scratch area can run;
   - there is no seccomp filter;
   - tested on one kernel only, and not at all in this round (BLOCKED).
5. **Model API keys reach the sandbox.** `ANTHROPIC_*`, `OPENAI_*`, `CLAUDE_*` and `CODEX_*` are
   passed by design, and network is allow-all by default, so code in the sandbox can use or send them.
6. **The fail-closed hook can block a broken install.** A broken hook install now blocks checked tools
   until `setup` restores it. That is intended, but it is a behaviour change for users.
7. **Inside the sandbox, a host's "don't ask again" may not persist** (NOT_VERIFIED). Host settings
   are now read-only there.
8. **Release gating** depends on SYN-08 and SYN-09.

## F. Product readiness

**Technical Preview.**

Why not higher:

- The security-relevant parts (policy hook, runtime isolation, foundation reuse) are PARTIAL by their
  own reports.
- No entry or component has an independent security review.
- Real host sessions under isolation are NOT_VERIFIED, and Linux isolation was not exercised this
  round.
- The release sign-off on file belongs to earlier releases (SYN-08).
- The CI changes have not run.

Why not Experimental: the core install, rollback, gates and policy paths have 1766 passing tests,
coverage above 80% on every metric, and real-kernel security tests on macOS.

## G. Owner decisions

1. **Sign-off (SYN-08).** Untick S1–S11 for the next release and re-review them against the
   documents that still exist (S6 cites migration paths removed by ADR-031; S11 cites the deleted 14).
   Optionally make `release:check` tie a sign-off to the package version it was given for.
2. **Branch ruleset (SYN-09).** Require at least one approval and the CI checks (`test (…)` matrix
   jobs) before merging to `main`.
3. **Private vulnerability reporting.** Enable it, then update `SECURITY.md` to point at it.
4. **CODEOWNERS.** Name real owners if wanted.
5. **Linux isolation evidence.** Allow adding the `bwrap` AppArmor profile on the test VM (or provide
   another Linux host) to run tests 1–12, 10b and 10c, and decide whether one kernel is enough for
   the stated PARTIAL.
6. **macOS Keychain.** Accept the residual risk, or close `com.apple.SecurityServer` in the Seatbelt
   profile and find another way for hosts to sign in.
7. **minimatch (SYN-14).** Update the lockfile in a reviewed change, or wait for typescript-eslint.
8. **Fail-closed hook (SYN-02).** Confirm the behaviour change for the release notes.
9. **Merge.** Review the commits on `hardening/syntra-audit` and decide whether to push and open a
   pull request. Nothing has been pushed.

## H. Status after merge (added 2026-12-07)

Sections A–G above describe the audit as it was before the merge and are kept as written. This
section records what happened next. The follow-up round is in
[SYNTRA-POST-MERGE-READINESS.md](SYNTRA-POST-MERGE-READINESS.md). The round after PR #5 is in
[SYNTRA-PRIVATE-BETA-READINESS.md](SYNTRA-PRIVATE-BETA-READINESS.md).

- **Merged.** The branch was pushed and opened as PR #3, then merged by the owner into `main` as
  `b74ceb4` (a merge commit, so the branch history is part of `main`).
- **CI on `b74ceb4`, read from GitHub.**
  - Workflow `CI`, run 47681810554, `push` event: success, 8/8 jobs. Every step passed: install
    without scripts, typecheck, lint, coverage on Ubuntu with Node 22, tests on the other jobs, catalog
    and `npm audit --audit-level=high`.
  - Workflow `Templates`, run 47681810612: success, 7/7 jobs.
- **Follow-up round.** Opened as PR #4; CI run 47733776941 on it: success, 9/9 jobs, including the
  new Linux isolation job (x86_64, Ubuntu 22.04).
- **Merged.** The owner merged PR #4 into `main` as `1187b64`; CI `push` run 47734679056: success,
  9/9 jobs.
- **Findings changed by the follow-up round (PR #4):**

| ID | Before | After the follow-up round |
|---|---|---|
| SYN-08 | OPEN (owner) | Fixed in code: `release:check` no longer reads S1–S11 as approval; each version needs `releases/<version>.json`. No approval exists yet, so the release check is NOT_READY |
| SYN-09 | OPEN (owner) | Still OPEN; the proposal is in [SYNTRA-BRANCH-PROTECTION-PROPOSAL.md](SYNTRA-BRANCH-PROTECTION-PROPOSAL.md) |
| SYN-11 | FIXED, NOT_VERIFIED in CI | PASS on GitHub (CI run 47681810554) |
| SYN-14 | DEFERRED | Fixed: minimatch 11.0.10, `npm audit` 0 vulnerabilities |
| SYN-15 | Verification NOT_VERIFIED | PARTIAL: the 7 template checks PASS in CI within their scope (install, typecheck, build); unit tests, lint, audit and native builds stay NOT_VERIFIED |
| SYN-05 (Linux) | BLOCKED | 10b PASS and the 10c difference confirmed on a Debian 12 VM with default settings and on the x86_64 Ubuntu 22.04 CI runner |
| SYN-12 | SECURITY.md added | SECURITY.md wrongly said no support window was published; corrected |
