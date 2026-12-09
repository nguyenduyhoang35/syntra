# Technical Preview release report: create-syntra 2.2.0-preview.6 (candidate)

Date: 2026-12-09. Branch `release/2.2.0-preview.6`, base `main` at `c444025`. Prepared by the maintainers'
coding agent; no independent person has reviewed it. Run on macOS 26.2 arm64 unless a CI run is named.

## Conclusions

| Question | Answer | Why |
|---|---|---|
| Technical Preview | **READY** (as a candidate) | Every automated release gate passes (below). Open items are known issues with workarounds. |
| Release | **NOT READY** | Two blockers only the owner can clear: a CI run on the release commit and the approval record `releases/2.2.0-preview.6.json` ([owner actions](#owner-actions-for-220-preview6)). |

## What this candidate changes (since 2.2.0-preview.5)

Pull request #33; details in the [CHANGELOG](../../CHANGELOG.md#220-preview6---2026-12-09).

- **Codex `AGENTS.md` no longer lists pack agents** (#33): Codex does not get pack agents, but the always-loaded
  list named them. On a real Java project with a 14-agent pack the managed section was 29,145 bytes, over the
  24 KiB budget, so `setup` and `update` with Codex failed with `E_T0_BUDGET`; with this change it is under the
  budget. Claude Code is unchanged.

No other change to `src/`. `src/isolation` is unchanged since 2.2.0-preview.2.

## Evidence

| Check | Result |
|---|---|
| `npm run release:check -- --channel preview` | All gates PASS except `CI passed on the release candidate` (NOT_VERIFIED: no approval record names a CI run); approvals MISSING (8 items) |
| Tests | 2280 passed, 2 skipped; coverage thresholds met. The first `release:check` run had 1 failed and 3 skipped; it did not repeat in the next runs, and the failing test was not named in that output (see below) |
| Typecheck, lint, catalog, evaluation baseline | PASS |
| `npm audit` | 0 critical, 0 high, 0 moderate, 0 low |
| Package | `create-syntra-2.2.0-preview.6.tgz`: 1486 files, 1.4 MB, 6.0 MB unpacked |
| Maintainability against `main` | Left to the pull request's `maintainability baseline (trusted)` job |
| `--version` | `create-syntra 2.2.0-preview.6 (preview channel)` |

**Intermittent test failure.** The first `release:check` on this branch, run right after `npm ci`, reported 1 failed,
2278 passed and 3 skipped; the release check prints only the totals, so the test is not known. Five later runs (one
`release:check`, one `test:coverage`, three `vitest run` with the JSON reporter) had no failure and 2 skipped. The CI
run on the merge commit is the evidence the approval record names.

Not run for this candidate: install from the tarball with the product workflows, and Windows outside CI
(the CI matrix runs Windows on Node 20, 22, 24).

## Owner actions for 2.2.0-preview.6

1. Review and merge this pull request. Wait for CI to pass on the merge commit on `main`.
2. Merge the approval record pull request for `releases/2.2.0-preview.6.json`, which the agent opens once that CI
   run passes; merging it is the approval. Read the statements first.
3. Run the release workflow on `main` with channel `preview` (trusted publishing, environment
   `npm-release`). Do not move `latest`.

---

# Previous release: create-syntra 2.2.0-preview.5

Published on 2026-12-09 ([below](#published-220-preview5)). The text up to that section is the candidate report as
it was written before publishing.

Date: 2026-12-09. Branch `release/2.2.0-preview.5`, base `main` at `78bf2ba`. Prepared by the maintainers'
coding agent; no independent person has reviewed it. Run on macOS 26.2 arm64 unless a CI run is named.

### Conclusions

| Question | Answer | Why |
|---|---|---|
| Technical Preview | **READY** (as a candidate) | Every automated release gate passes (below). Open items are known issues with workarounds. |
| Release | **NOT READY** | Two blockers only the owner can clear: a CI run on the release commit and the approval record `releases/2.2.0-preview.5.json` ([owner actions](#owner-actions-for-220-preview5)). |

### What this candidate changes (since 2.2.0-preview.4)

Pull request #30; details in the [CHANGELOG](../../CHANGELOG.md#220-preview5---2026-12-09).

- **Skill descriptions say what the skill does** (#30): a skill's `SKILL.md` description is its `description`
  followed by its `triggers`. Before, it was `triggers` alone, so a pack skill whose triggers were only example
  requests told the agent nothing about the skill. Toolkit skills, whose triggers already contain the
  description, are unchanged.
- **Stack-neutral clean-code and testing rules** (#30): projects in a language other than JavaScript or
  TypeScript get rules that name no JavaScript tool, instead of "Clean Code — JavaScript Rules" and Jest examples.

Both were found installing a pack on a real Java repository. No other change to `src/`. `src/isolation` is
unchanged since 2.2.0-preview.2.

### Evidence

| Check | Result |
|---|---|
| `npm run release:check -- --channel preview` | All gates PASS except `CI passed on the release candidate` (NOT_VERIFIED: no approval record names a CI run); approvals MISSING (8 items) |
| Tests | 2280 passed, 2 skipped; coverage thresholds met |
| Typecheck, lint, catalog, evaluation baseline | PASS |
| `npm audit` | 0 critical, 0 high, 0 moderate, 0 low |
| Package | `create-syntra-2.2.0-preview.5.tgz`: 1486 files (two new neutral rule bodies), 1.4 MB, 6.0 MB unpacked |
| Maintainability against `main` | Left to the pull request's `maintainability baseline (trusted)` job |
| `--version` | `create-syntra 2.2.0-preview.5 (preview channel)` |

Not run for this candidate: install from the tarball with the product workflows, and Windows outside CI
(the CI matrix runs Windows on Node 20, 22, 24).

### Owner actions for 2.2.0-preview.5

1. Review and merge this pull request. Wait for CI to pass on the merge commit on `main`.
2. Record the eight approval items in `releases/2.2.0-preview.5.json` yourself, with the CI run of that
   commit (see `releases/2.2.0-preview.4.json`). Commit only that file; `main` takes it through a pull request.
3. Run `npm run release:check -- --channel preview` on that commit; it must print READY.
4. Run the release workflow on `main` with channel `preview` (trusted publishing, environment
   `npm-release`). Do not move `latest`.

### Published (2.2.0-preview.5)

| Item | Value |
|---|---|
| Package | `create-syntra` |
| Version | `2.2.0-preview.5` |
| Registry | https://www.npmjs.com/package/create-syntra/v/2.2.0-preview.5 |
| Dist-tags after publishing | `preview` → 2.2.0-preview.5; `latest` → 2.2.0-preview.1 (unchanged, see KI-10) |
| Published | 2026-12-09T13:07:14.304Z (registry `time`) |
| Source commit | `1c0b41e4ac353847acb47724445ab593da53398a` on `main` (merge of #32; differs from the candidate `8e67913` only by `releases/2.2.0-preview.5.json`) |
| Release run | [48307403044](https://github.com/nguyenduyhoang35/syntra/actions/runs/48307403044), environment `npm-release` approved by the owner; `release:check` READY |
| Tarball SHA-256 | `38fb16b612e507c05705577a565b998ba547b29f855bbfe4da38c36a4561da47` |
| npm shasum / integrity | `ac105392d303a2d2184f518b2f01f57bbaddc972` / `sha512-jPG+Dqng6KZuggN1LzD4fmYA2UKjmUy+BNtcWcHnfXbOR5INg3U82X5nFV0jpFVvwO6v8Dq0pr27Sl2aL3HS2g==` |
| Files | 1,486; no install scripts |

**How it was checked.** As for 2.2.0-preview.4: anonymous reads (an empty npm user config), the version read
from the registry, the tarball downloaded and hashed; its SHA-512 equals the registry `integrity`.

- **Provenance:** two attestations for `pkg:npm/create-syntra@2.2.0-preview.5` (npm publish v0.1 and SLSA
  provenance v1), both with the downloaded tarball's SHA-512 as subject digest. The SLSA statement names
  `.github/workflows/release.yml` of `github.com/nguyenduyhoang35/syntra`, ref `refs/heads/main`, commit
  `1c0b41e`. Sigstore log entries [4310011224](https://search.sigstore.dev/?logIndex=4310011224) and
  [4310058959](https://search.sigstore.dev/?logIndex=4310058959).
- **`npm audit signatures`** in a clean project with the package installed: 11 packages with verified registry
  signatures, 3 with verified attestations.

---

# Previous release: create-syntra 2.2.0-preview.4

Published on 2026-12-09 ([below](#published-220-preview4)). The text up to that section is the candidate report as
it was written before publishing.

Date: 2026-12-09. Branch `release/2.2.0-preview.4`, base `main` at `5fb77fb`. Prepared by the maintainers'
coding agent; no independent person has reviewed it. Run on macOS 26.2 arm64 unless a CI run is named.

### Conclusions

| Question | Answer | Why |
|---|---|---|
| Technical Preview | **READY** (as a candidate) | Every automated release gate passes (below). Open items are known issues with workarounds. |
| Release | **NOT READY** | Two blockers only the owner can clear: a CI run on the release commit and the approval record `releases/2.2.0-preview.4.json` ([owner actions](#owner-actions-for-220-preview4)). |

### What this candidate changes (since 2.2.0-preview.3)

Pull request #27; details in the [CHANGELOG](../../CHANGELOG.md#220-preview4---2026-12-09).

- **`.syntra/.gitignore` excludes `reports/`** (#27): a project command that wrote to `.syntra/reports/` before
  any gate did (a SARIF checker run by hand for `gate.findings`) left the folder unignored, and `git add .syntra`
  committed the report. Found installing a pack on a clone of a real Java repository. The next `setup` or
  `update` rewrites the file in existing installs.

No other change to `src/`. `src/isolation` is unchanged since 2.2.0-preview.2.

### Evidence

| Check | Result |
|---|---|
| `npm run release:check -- --channel preview` | All gates PASS except `CI passed on the release candidate` (NOT_VERIFIED: no approval record names a CI run); approvals MISSING (8 items) |
| Tests | 146 files, 2274 passed, 2 skipped; coverage thresholds met |
| Typecheck, lint, catalog | PASS |
| `npm audit` | 0 critical, 0 high, 0 moderate, 0 low |
| Package | `create-syntra-2.2.0-preview.4.tgz`: 1484 files, 1.4 MB, 6.0 MB unpacked |
| Maintainability against `main` | 0 new, 0 worsened, 0 baseline changes |
| `--version` | `create-syntra 2.2.0-preview.4 (preview channel)` |

Not run for this candidate: install from the tarball with the product workflows, and Windows outside CI
(the CI matrix runs Windows on Node 20, 22, 24).

### Owner actions for 2.2.0-preview.4

1. Review and merge this pull request. Wait for CI to pass on the merge commit on `main`.
2. Record the eight approval items in `releases/2.2.0-preview.4.json` yourself, with the CI run of that
   commit (see `releases/2.2.0-preview.3.json`). Commit only that file; `main` takes it through a pull request.
3. Run `npm run release:check -- --channel preview` on that commit; it must print READY.
4. Run the release workflow on `main` with channel `preview` (trusted publishing, environment
   `npm-release`). Do not move `latest`.

### Published (2.2.0-preview.4)

| Item | Value |
|---|---|
| Package | `create-syntra` |
| Version | `2.2.0-preview.4` |
| Registry | https://www.npmjs.com/package/create-syntra/v/2.2.0-preview.4 |
| Dist-tags after publishing | `preview` → 2.2.0-preview.4; `latest` → 2.2.0-preview.1 (unchanged, see KI-10) |
| Published | 2026-12-09T04:02:21.620Z (registry `time`) |
| Source commit | `ebc5e47b1ecc37bd15f2972e7ef90aa56c817ef4` on `main` (merge of #29; differs from the candidate `b92831f` only by `releases/2.2.0-preview.4.json`) |
| Release run | [48224454385](https://github.com/nguyenduyhoang35/syntra/actions/runs/48224454385), environment `npm-release` approved by the owner; `release:check` READY |
| Tarball SHA-256 | `81d5c24d101b901db24396bcc3876cd4263ace977e71f6c7202a98f061db2ae9` |
| npm shasum / integrity | `17f52a5d7a34009c358867b7c7de2e9d9541f196` / `sha512-11JVv2j52NTSZXlRbQ5Q5MdjKEzMsNBA2Y3M7xLZO3yKq2U2VzgC5Xe+9vexvae1LT1TT7wHQUToZhPGVedTzg==` |
| Files | 1,484; no install scripts |

**How it was checked.** As for 2.2.0-preview.3: anonymous reads (an empty npm user config), the version read
from the registry, the tarball downloaded and hashed; its SHA-512 equals the registry `integrity`.

- **Provenance:** two attestations for `pkg:npm/create-syntra@2.2.0-preview.4` (npm publish v0.1 and SLSA
  provenance v1), both with the downloaded tarball's SHA-512 as subject digest. The SLSA statement names
  `.github/workflows/release.yml` of `github.com/nguyenduyhoang35/syntra`, ref `refs/heads/main`, commit
  `ebc5e47`. Sigstore log entries [4303925217](https://search.sigstore.dev/?logIndex=4303925217) and
  [4303931799](https://search.sigstore.dev/?logIndex=4303931799).
- **`npm audit signatures`** in a clean project with the package installed: 11 packages with verified registry
  signatures, 3 with verified attestations.

---

# Previous release: create-syntra 2.2.0-preview.3

Published on 2026-12-09 ([below](#published-220-preview3)). The text up to that section is the candidate report as
it was written before publishing.

Date: 2026-12-09. Branch `release/2.2.0-preview.3`, base `main` at `b7415ac`. Prepared by the maintainers'
coding agent; no independent person has reviewed it. Run on macOS 26.2 arm64 unless a CI run is named.

### Conclusions

| Question | Answer | Why |
|---|---|---|
| Technical Preview | **READY** (as a candidate) | Every automated release gate passes (below). Open items are known issues with workarounds. |
| Release | **NOT READY** | Two blockers only the owner can clear: a CI run on the release commit and the approval record `releases/2.2.0-preview.3.json` ([owner actions](#owner-actions-for-220-preview3)). |

### What this candidate changes (since 2.2.0-preview.2)

Pull requests #15–#23; details in the [CHANGELOG](../../CHANGELOG.md#220-preview3---2026-12-09).

- **Stack-aware content and `.syntra/selection.json`** (#17): agents and guidance only for the stacks a
  project uses; a project can leave out entries, each with a reason.
- **`gate.findings`** (#18): SARIF from any checker; only new or more severe findings fail, against a
  signed baseline.
- **Policy command matching parses the shell** (#19): wrappers, `bash -c`, `$(…)`, aliases, refspecs;
  commands that cannot be checked ask.
- **Project and pack restrictions** (#20, #23): `.syntra/policy.json` and a pack's `policy` section add
  ask-only rules for protected branches, production hosts, database writes and clients, and secret files
  (read and write). Loosening keys are refused.
- **`workspace`** (#21, experimental): set up, update, check and roll back every repository in a folder.
- **Selective JVM regression proof** (#22): `"select": "changed-tests"` runs only changed test classes on
  the base and the change.

### Evidence

| Check | Result |
|---|---|
| `npm run release:check -- --channel preview` | All gates PASS except `CI passed on the release candidate` (NOT_VERIFIED: no approval record names a CI run); approvals MISSING (8 items) |
| Tests | 146 files, 2273 passed, 2 skipped; coverage thresholds met |
| Typecheck, lint, catalog | PASS |
| `npm audit` | 0 critical, 0 high, 0 moderate, 0 low |
| Package | `create-syntra-2.2.0-preview.3.tgz`: 1484 files, 1.4 MB, 6.0 MB unpacked; no secret; every published file tracked |
| Maintainability against `main` | 0 new, 0 worsened, 0 baseline changes |
| `--version` | `create-syntra 2.2.0-preview.3 (preview channel)` |

Not run for this candidate: install from the tarball with the product workflows, and Windows outside CI
(the CI matrix runs Windows on Node 20, 22, 24).

### Owner actions for 2.2.0-preview.3

1. Review and merge this pull request. Wait for CI to pass on the merge commit on `main`.
2. Record the eight approval items in `releases/2.2.0-preview.3.json` yourself, with the CI run of that
   commit (see `releases/2.2.0-preview.2.json`). Commit only that file.
3. Run `npm run release:check -- --channel preview` on that commit; it must print READY.
4. Run the release workflow on `main` with channel `preview` (trusted publishing, environment
   `npm-release`). Do not move `latest`.

### Published (2.2.0-preview.3)

| Item | Value |
|---|---|
| Package | `create-syntra` |
| Version | `2.2.0-preview.3` |
| Registry | https://www.npmjs.com/package/create-syntra/v/2.2.0-preview.3 |
| Dist-tags after publishing | `preview` → 2.2.0-preview.3; `latest` → 2.2.0-preview.1 (unchanged, see KI-10) |
| Published | 2026-12-09T02:30:28.297Z (registry `time`) |
| Source commit | `f61be79b417652b968395ed69a12c8ac6a96e550` on `main` (merge of #26; differs from the candidate `ef2175a` only by `releases/2.2.0-preview.3.json`) |
| Release run | [48212411939](https://github.com/nguyenduyhoang35/syntra/actions/runs/48212411939), environment `npm-release` approved by the owner; `release:check` READY |
| Tarball SHA-256 | `9d76885d010f0afc800e8e9b0e7e8509feec36c6c8de8f4703f96b4040075644` |
| npm shasum / integrity | `c217e9e95605ac4ec692e652c1a8c60c5006acbb` / `sha512-c4THCAV2WVxHLjqfV2sBMQrnvrjRqKVXrLAg+gHlrA+CwPGICKd+EC4rxjcWoxSFq7rzShBH/jlmqtGkzsh30w==` |
| Files | 1,484; no install scripts |

**How it was checked.** As for 2.2.0-preview.2: anonymous reads (an empty npm user config), the version read
from the registry, the tarball downloaded and hashed; its SHA-512 equals the registry `integrity`.

- **Provenance:** two attestations for `pkg:npm/create-syntra@2.2.0-preview.3` (npm publish v0.1 and SLSA
  provenance v1), both with the downloaded tarball's SHA-512 as subject digest. The SLSA statement names
  `.github/workflows/release.yml` of `github.com/nguyenduyhoang35/syntra`, ref `refs/heads/main`, commit
  `f61be79`. Sigstore log entries [4303640427](https://search.sigstore.dev/?logIndex=4303640427) and
  [4303645049](https://search.sigstore.dev/?logIndex=4303645049).
- **`npm audit signatures`** in a clean project with the package installed: 11 packages with verified registry
  signatures, 3 with verified attestations.

---

# Previous release: create-syntra 2.2.0-preview.2

Date: 2026-12-08. Branch `engineering/integrity-system`, base `main` at `77f33f9`. Prepared by the
maintainers' coding agent; no independent person has reviewed it yet. Everything below was run on the
machine that built the candidate (macOS 26.2 arm64, Node 24.21.0, npm 11.19.0) unless a CI run is named.

### Conclusions

| Question | Answer | Why |
|---|---|---|
| Engineering Integrity | **NOT READY** | The mechanism is built and tested (signed approvals, trusted CI, 38 bypass scenarios), but it protects nothing until the owner signs the first baseline and applies the GitHub settings ([owner actions](#owner-actions) 1–6). |
| Technical Preview | **READY** (as a candidate) | Installs from the release tarball; the eleven product workflows behave as documented (31 steps; see C); every template script passes; the full suite passes. Open items are known issues with workarounds. |
| Private Beta | **NOT ASSESSED** | Not in scope of this round. |
| Release | **PUBLISHED_AND_VERIFIED** | Published to npm on 2026-12-08 by the release workflow through trusted publishing (no token), dist-tag `preview` only. The registry tarball is byte-identical to the one built from the candidate, its provenance names `release.yml` on `main` at `257486a`, and a clean install from npm passes the product workflows ([F](#f-published)). |

Release status: **PUBLISHED_AND_VERIFIED**. Engineering Integrity stays NOT READY: the owner has not
signed the first baseline (owner actions 1–4) and the ruleset still requires a pull request only (step 5).

### A. What this candidate changes

- **Baseline approvals are signatures.** A change that grows the maintainability baseline (more accepted
  findings, looser settings, fewer tests or assertions, edits to protected files, new signers) passes only
  with an SSH signature over repository, base commit, reviewed candidate commit, growth digest, signer,
  time and reason. The trust root is the base revision's `.syntra/allowed_signers`, or for the first
  baseline keys from outside the repository (in CI: the owner's GitHub signing keys). A name typed after
  `--by` proves nothing on its own. Details: [quality gates](../engineering/quality-gates.md#baseline-protection).
- **The required check runs trusted code.** `maintainability.yml` (`pull_request_target`) builds the gate
  from the target branch and reads the pull request's commits as git objects; it installs and runs nothing
  from the pull request.
- **Measured scope widened.** `templates/**`, `benchmarks/**` and `tests/**/*.cjs` are measured (581
  files). 10 template findings were fixed; 20 are proposed exemptions and 3 benchmark paths are excluded
  as test data, each with reason, impact and exit criteria in the
  [register](../engineering/tech-debt-register.md#template-exemptions). The test override is 300 lines
  (was 400; 0 new findings at 300, 6 at 150).
- **New rule:** `weakened-test` also flags `expect(x).toBe(x)` on a plain reference (self-comparison),
  with 9 unit tests and a bypass scenario; calls such as `expect(f()).toBe(f())` are not flagged, since two
  calls may differ.
- **Templates fixed** (they ship in the package): a project created from the npm package had no
  `.gitignore`; the NestJS starter crashed without install scripts (`bcrypt`); `lint` failed in all seven
  templates; several `test` scripts had no tests; `db:seed` pointed at a missing file. The template CI now
  runs `lint` and `test` too.

The full list is in the [changelog](../../CHANGELOG.md).

### B. Owner decisions D1–D8

None of these is decided by this report. "State" is what the candidate does today.

| | Decision | Options | State in the candidate | Recommendation | Risk if left | Gate / user impact |
|---|---|---|---|---|---|---|
| D1 | Approve the first baseline | Approve / approve after changes / reject | 162 accepted entries (138 debt in TD-01–TD-07, 24 exemptions) | Approve after reading the template exemptions | Gate stays NOT_VERIFIED on `main`: no protection | Required check passes once signed |
| D2 | Close the bootstrap gap | Signing (done) / narrower agent credential (P4) / accept | Signing implemented; P4 needs the owner | Keep signing; give agents no access to the signing key | An agent with the key can sign | None |
| D3 | Measured scope | Narrow / add benchmarks and tests / add templates | All three added | Keep | Template and benchmark code regress unseen | 20 template exemptions to accept |
| D4 | Test override | 400 / 300 / 150 | 300 | Keep 300; 150 needs 6 splits | Long tests hide weak assertions | None at 300 |
| D5 | CODEOWNERS for the gate | Add / leave | Added (gate source, tests, workflows, settings, register) | Keep, and require code-owner review | CODEOWNERS without the ruleset setting does nothing | Owner reviews those paths |
| D6 | Type-check `--ui` output in CI | Add the four UI libraries to `templates.yml` / manual | Release matrix ran all 4 libraries × Next.js and Vite; CI runs the default only | Add to CI | A UI overlay breaks unnoticed | ~8 more CI jobs weekly |
| D7 | Ruleset changes | Apply / defer | Not applied (settings, not code) | Apply ([owner actions](#owner-actions) 5) | KI-12: merges without checks | PRs wait for checks and review |
| D8 | Template lint | Fix / leave | Fixed | Done | — | — |

### C. Evidence

### Checks on the candidate

| Check | Result | Notes |
|---|---|---|
| `npm run typecheck` | PASS | |
| `npm run lint` (`--max-warnings 0`) | PASS | |
| `npm test` | PASS after fixes: 1985 tests, 1983 passed, 2 skipped | The first run had 3 failures from this round's own changes (register listing, a link to this report, a template test count); fixed and rerun |
| Coverage | PASS (thresholds 80%): statements 90.99%, branches 81.37%, functions 94.40%, lines 94.21%; 1983 passed, 2 skipped. Low spots: `src/cli/spec-intel-commands.ts` 13.5% lines, `src/shared/ssh-signature.ts` 50% branches (error paths of `ssh-keygen`) | `vitest run --coverage` |
| `foundation maintainability` (self) | PASS: 581 files, 0 new, 0 worsened, 138 accepted debt, 24 exempted | Without `--base`: growth against `main` needs the owner's signature (D1) |
| Bypass scenarios | 38 scenarios, 55 cases pass; 12 mutations of the gate, all caught | [adversarial review](../audits/ENGINEERING-INTEGRITY-ADVERSARIAL.md) |
| `release:check --channel preview` | 17 checks PASS (build, typecheck, lint, coverage, catalog, evaluation regressions, `npm audit` 0 advisories, version, package contents, no secret, dist from source, files from the release commit, doc links, Node range, changelog, lockfile, channel); CI run NOT_VERIFIED; approval record missing | Blockers in [E](#e-release) |

### Template matrix

Each combination created with `create … -y`, installed with `npm install --ignore-scripts`, Prisma
client generated where the template uses Prisma, then every declared script run (`-` = not declared).
Final run on the candidate's templates:

| Template | `create -t …` | Install | `prisma generate` | typecheck | lint | test | build |
|---|---|---|---|---|---|---|---|
| Express | `backend -f express` | PASS | PASS | PASS | PASS | PASS | PASS |
| NestJS | `backend -f nestjs` | PASS | PASS | - (`nest build` type-checks) | PASS | PASS | PASS |
| Next.js + shadcn/ui | `frontend -f nextjs -u shadcn` | PASS | n/a | PASS | PASS | - | PASS |
| Next.js + Ant Design | `frontend -f nextjs -u antd` | PASS | n/a | PASS | PASS | - | PASS |
| Next.js + Chakra UI | `frontend -f nextjs -u chakra` | PASS | n/a | PASS | PASS | - | PASS |
| Next.js + Semantic UI | `frontend -f nextjs -u semantic` | PASS | n/a | PASS | PASS | - | PASS |
| Vite + shadcn/ui | `frontend -f vite -u shadcn` | PASS | n/a | PASS | PASS | PASS | PASS |
| Vite + Ant Design | `frontend -f vite -u antd` | PASS | n/a | PASS | PASS | PASS | PASS |
| Vite + Chakra UI | `frontend -f vite -u chakra` | PASS | n/a | PASS | PASS | PASS | PASS |
| Vite + Semantic UI | `frontend -f vite -u semantic` | PASS | n/a | PASS | PASS | PASS | PASS |
| Full-stack (Next.js + tRPC) | `fullstack` | PASS | PASS | PASS | PASS | - | PASS |
| Expo | `mobile -f expo` | PASS | n/a | PASS | PASS | PASS | - (native build not run) |
| React Native CLI | `mobile -f cli` | PASS | n/a | PASS | PASS | PASS | - (native build not run) |

No template declares a script that fails. Next.js and full-stack declare no `test` script.

Not run: dependency audit, install scripts, native iOS/Android builds. Packages with install scripts that
were skipped (all upstream, none in Syntra): `prisma` (preinstall), `@prisma/client` and `@prisma/engines`
(postinstall), `esbuild` (postinstall), `@nestjs/core` (postinstall, funding message),
`react-native-screens` (postinstall). The React Native CLI template has no `ios/` and `android/`
projects; its README says how to create them.

### Install from the release tarball

`npm pack --ignore-scripts`: `create-syntra-2.2.0-preview.2.tgz`, 1,419 files, 1,358,783 bytes,
**SHA-256 `d43be64831ad6b434d9dc9ec4b75ae4b826be6eb6d42a68be4d79409e22812fc`**. The tarball has no
`src/`, no test directories outside templates, no `.env` file, no private key, and no local path other
than an example in a comment; the token patterns found are the redaction rules. No lifecycle script of
`create-syntra` runs on install. Packing again from commit `da28d36` gave the same SHA-256 (the release
report and other docs are not in the package).

Installed globally into an empty npm prefix with its own `HOME`, then run on a new git project with one
`node:test` test. Claude Code and Codex are not installed on this machine.

| # | Workflow | Steps | Expected | Actual |
|---|---|---|---|---|
| W1 | Diagnose | `diagnose` | Checks with fixes, exit 0 | As expected |
| W2 | Preview changes | `diff --adapter claude-code,codex` | Plan and diff, nothing written | As expected |
| W3 | Install | `setup --adapter claude-code,codex --yes`, `doctor`, `hosts check` | Installed, healthy | As expected |
| W4 | Gates | `gates list`, `gates run` | Real results; missing tools NOT_VERIFIED, exit 2 | Unit tests and security scan PASS; build, lint and coverage NOT_VERIFIED with the exact line to add (KI-08) |
| W5 | Spec | `spec specify`, `spec check` | Spec drafted; check lists what is open | 5 errors: open questions, no requirement, no task (expected before `clarify`) |
| W6 | Plan | `plan "<bug>"`, then with `--files`, then `--domain backend` | Valid plan | Invalid without a domain, also with `--files` (file in no known area); valid with `--domain` (KI-05, workaround corrected) |
| W7 | Context | `context index`, `context impact src/add.js` | Index, dependents and tests | As expected |
| W8 | Maintainability gate in a plain JS project | `foundation maintainability` | NOT_VERIFIED without `typescript` | As expected, with the install hint |
| W9 | Undo | `rollback`, `doctor`, `uninstall`, `git status` | Project as before setup | Clean apart from `specs/` (the user's spec) and `.syntra/` (kept by design) |
| W10 | Upgrade | setup with the published 2.2.0-preview.1, `update` (preview), `update --yes`, `doctor`, `rollback`, 2.2.0-preview.1 `doctor`, `uninstall` | Upgrade, then back | 7 changes listed, applied with `--yes`; healthy after; rollback healthy under 2.2.0-preview.1; uninstall clean |
| W11 | Template from the package | `create api -t backend -f express -y` | `.gitignore` present | `.gitignore` with `.env`, no stray `gitignore` |

Of the 31 steps, 28 matched the harness's expectation. The other 3 were the harness's mistakes, not the
product's: `plan --files` stays invalid (KI-05, above); and after a second `setup` that changed nothing (so
it made no transaction), `rollback` undid the first install, after which `doctor` correctly reported
NOT_INSTALLED and `uninstall` correctly had nothing to undo. The run log is not committed (it holds local paths).

Limits: one machine and one OS. Host programs not exercised: **Claude Code: not verified on this
candidate** (verified on 2.2.0-preview.1, 2026-12-07; its generated configuration is covered by tests);
**Codex: not verified** (KI-06). Cursor and Windsurf: no adapter, no claim.

### D. Security and privacy review

Three different things, with different evidence:

| Layer | What it does | Evidence on this candidate |
|---|---|---|
| Policy hook | Checks the tool calls an agent makes through Claude Code or Codex (paths, commands, `.syntra` writes) | Unit and security tests in the full suite. It is a guard, not a boundary: a program the agent starts is not checked (KI-01) |
| Seatbelt (macOS) | `run deliver --isolation restricted`: filesystem and network limits for the host process | The isolation security tests on this machine's kernel, run earlier the same day: 42 passed, 2 skipped (bubblewrap-specific cases). Code under `src/isolation`, `src/installer`, `src/adapters` is unchanged on this branch |
| bubblewrap (Linux) | Same, on Linux | CI job `isolation (ubuntu-22.04, bubblewrap)` passed on `main` `77f33f9` ([run 48007253362](https://github.com/nguyenduyhoang35/syntra/actions/runs/48007253362)); the isolation code is unchanged since |

Reviewed for this candidate:

- **Approvals:** signature over a canonical payload, namespace-bound; principal checked against the trust
  root; repository, base and candidate bound; a changed candidate voids it; `ssh-keygen` missing or failing
  gives NOT_VERIFIED, never approved. Covered by unit tests, S30–S38 and 12 mutations.
- **Trusted CI:** checks out the base, fetches the pull request as objects, runs no pull request code, uses
  `persist-credentials: false` and read-only permissions. Limits: the first pull request (the one adding the
  workflow) is not checked by it; a same-named check from another workflow needs the check bound to the
  GitHub Actions app.
- **Installer:** unchanged; path traversal, symlink, hard link and TOCTOU cases are in `tests/security/`.
- **Package:** see the tarball checks in C. Templates now ship an ignore file that excludes `.env`.
- **Templates:** no install scripts are needed; seed scripts read credentials from `.env`, and the
  example leaves the password empty.

Not claimed: a third-party security review; Windows isolation (none exists); Codex hook behaviour on a
signed-in Codex.

### E. Release

| Requirement | State |
|---|---|
| Version and changelog | `2.2.0-preview.2`; the changelog section read "release candidate, not published" until publication |
| Channel | Technical Preview, dist-tag `preview`; not Stable |
| Package checks | PASS (contents, no private files); SHA-256 above |
| Committed release commit | `da28d36` on `engineering/integrity-system`; `release:check` confirms every published file is tracked |
| CI on the candidate | PASS on `aa164c9` (pull request #12): `test` on Linux, macOS and Windows with Node 20, 22 and 24, `package` on all three, `isolation` (bubblewrap), and all 7 `template` jobs ([CI](https://github.com/nguyenduyhoang35/syntra/actions/runs/48051463810), [Templates](https://github.com/nguyenduyhoang35/syntra/actions/runs/48051463872)). `release:check` reads the run from the release approval record, which only the owner writes |
| Release approval record `releases/2.2.0-preview.2.json` | Missing: 8 owner items (version, notes, CI, security, isolation, host delivery, evaluation, support window). Not created by the agent |
| npm trusted publishing | **Not verified.** `release.yml` is ready (`id-token: write`, `npm publish --provenance`), but npm's side cannot be read without the owner's login |
| `npm-release` environment | **Does not exist** (read 2026-12-08): the first release run would create it without reviewers |
| Old npm token | Treated as exposed; must be revoked and never used |

Result at the time of writing: **RELEASE CANDIDATE**. Nothing was published, tagged or approved by the
agent. The rows above describe the candidate before the owner's actions; [F](#f-published) records the
publication.

### F. Published

| Item | Value |
|---|---|
| Package | `create-syntra` |
| Version | `2.2.0-preview.2` |
| Registry | https://www.npmjs.com/package/create-syntra/v/2.2.0-preview.2 |
| Dist-tags after publishing | `preview` → 2.2.0-preview.2; `latest` → 2.2.0-preview.1 (unchanged, see KI-10) |
| Published | 2026-12-08T14:36:10.465Z (registry `time`) |
| Source commit | `257486aa67d2b74c7ca15de74b59904756f52196` on `main` (merge of #13; differs from the candidate `0d25bb6` only by `releases/2.2.0-preview.2.json`) |
| Release run | [48081854648](https://github.com/nguyenduyhoang35/syntra/actions/runs/48081854648), environment `npm-release` approved by the owner; `release:check` READY |
| Tarball SHA-256 | `d43be64831ad6b434d9dc9ec4b75ae4b826be6eb6d42a68be4d79409e22812fc`, identical to the local build in C |
| npm shasum / integrity | `ebc24a7fd1c5024b5220d449df882722419a5c3c` / `sha512-gUuNQgtKpL1OyqRnOCKsk/ULXlPTYL0tEdzv8rzYAnhixiACcWY9cKWBlnpjf5d2kvfZoPSVmqYGvO6tWkYGpw==` |
| Files | 1,419; no install scripts |

**How it was checked.** All reads were anonymous (an empty npm user config, no token in the
environment). Publishing was not judged from the workflow's exit code: the version was read from the
registry, and the tarball was downloaded and hashed once the registry served it (about five minutes
after the publish step).

- **Provenance:** the registry holds two attestations for `pkg:npm/create-syntra@2.2.0-preview.2`
  (npm publish v0.1 and SLSA provenance v1). Their subject digest is the SHA-512 of the downloaded
  tarball. The SLSA statement names workflow `.github/workflows/release.yml` of
  `github.com/nguyenduyhoang35/syntra`, ref `refs/heads/main`, commit `257486a`. Sigstore log entry
  [4299416045](https://search.sigstore.dev/?logIndex=4299416045).
- **`npm audit signatures`** in a clean project with the package installed: 11 packages with verified
  registry signatures, 3 with verified attestations, `create-syntra@2.2.0-preview.2` among them.
- **Reinstall from npm** in an isolated `HOME`, npm prefix and cache, with `--ignore-scripts`:
  `create-syntra --version` prints `create-syntra 2.2.0-preview.2 (preview channel)`. The workflow run of
  C repeated against the registry install gives the same 31 results as against the local tarball: 28 as
  expected, and the same 3 harness expectations that do not hold (W6 `plan --files`, KI-05; W9 doctor
  and uninstall after a no-op second setup, whose rollback removes the first install as designed).
  Upgrade from 2.2.0-preview.1 and its rollback (W10), and `create` with the `.gitignore` check (W11), pass.

**First publish failure.** The first release run ([48079670938](https://github.com/nguyenduyhoang35/syntra/actions/runs/48079670938))
failed with E404 at `npm publish`: the trusted publisher allowed only `npm stage publish`. The owner
allowed `npm publish` (not `npm dist-tag`) and the workflow was run again unchanged. The failed run
signed a provenance statement (Sigstore entry 4299365909) but published nothing.

**Known limitations** are those of [KNOWN-ISSUES.md](KNOWN-ISSUES.md). The release record has a single
approver, so separation of duties is NOT_MET, as declared in the record. No git tag was created.

**Still with the owner**

| Step | State |
|---|---|
| 1–4 Signing key, signer list, first signed baseline | Not done; Engineering Integrity stays NOT READY |
| 5 Ruleset `bao-ve-main` | Not done: requires a pull request only, 0 approvals, no required checks |
| 6 `npm-release` environment | Done: required reviewer `nguyenduyhoang35`, admins cannot bypass, branch `main` only, no secrets (read through the API) |
| 7 Trusted publishing | Done and proven by this publish. "Disallow tokens" in Publishing access: not confirmed; when last seen it still allowed granular tokens with 2FA bypass |
| 8 Revoke the old token | Reported done by the owner; cannot be checked without the owner's login |
| 9 Release approval record | Done by the owner (#13) |

### Owner actions

One command or setting per blocker, in order. Steps 1–4 are on the candidate branch; review its diff first.

1. **Signing key** (with a passphrase, or `-t ed25519-sk` on a hardware key):
   `ssh-keygen -t ed25519 -C "syntra approvals" -f ~/.ssh/syntra_signing`
2. **Publish it as a GitHub signing key** (CI reads the trust root from there):
   `gh auth refresh -h github.com -s admin:ssh_signing_key && gh ssh-key add ~/.ssh/syntra_signing.pub --type signing --title "syntra approvals"`
3. **List yourself as the signer for later changes**, then commit:
   `printf 'nguyenduyhoang35 namespaces="syntra-maintainability-approval" %s\n' "$(cut -d' ' -f1,2 ~/.ssh/syntra_signing.pub)" > .syntra/allowed_signers && git add .syntra/allowed_signers && git commit -m "chore: add maintainability approval signer"`
4. **Check and sign the first baseline** (the trusted workflow cannot check this pull request, because
   `main` does not have it yet):
   `npm ci --ignore-scripts && npm run build && gh api users/nguyenduyhoang35/ssh_signing_keys | node scripts/trust-root.cjs nguyenduyhoang35 > ../trust-root && node bin/cli.js foundation maintainability --approve --base origin/main --by nguyenduyhoang35 --key ~/.ssh/syntra_signing --reason "<what you reviewed and why you accept it>"`,
   then commit only the new file under `.syntra/approvals/`, and confirm with
   `node bin/cli.js foundation maintainability --base origin/main --trust-root ../trust-root` (exit 0).
5. **Ruleset on `main`** (Settings → Rules → `bao-ve-main`): require status checks `maintainability
   baseline (trusted)` (source: GitHub Actions), the `test` and `package` jobs of CI and `template (…)`;
   require 1 approval and review from code owners. Today it requires a pull request only (KI-12).
6. **Release environment**: create `npm-release` with yourself as required reviewer
   (Settings → Environments), restricted to the branch `main` (`release.yml` runs from `main`).
7. **npm trusted publishing**: on npmjs.com, `create-syntra` → Settings → Trusted publishing → GitHub
   Actions, repository `nguyenduyhoang35/syntra`, workflow `release.yml`, environment `npm-release`, with
   "Allow npm publish" (not "Allow npm dist-tag"); then "Require two-factor authentication and disallow
   bypass 2fa tokens".
8. **Revoke the old token**: `npm token list`, then `npm token revoke <id>` for the token used for
   2.2.0-preview.1.
9. **Release approval**: after CI is green on the merged commit, record the eight items in
   `releases/2.2.0-preview.2.json` yourself (see `releases/2.2.0-preview.1.json`), then run the release
   workflow on `main` with channel `preview`.

### Debt roadmap

Accepted debt only goes down (`--tighten`); none was added in this round.

| Order | Debt | Size | Impact | Next step | Exit |
|---|---|---|---|---|---|
| 1 | TD-03 `runHost` (`src/app/runs.ts`) | 137 lines, complexity 22, 8 parameters | correctness | Characterisation tests on its outcomes, then split delivery, event handling and verdict | Under 60 lines and complexity 15 |
| 2 | TD-01 `commandSpecIntel`, `commandMemory`, `commandRun` | complexity 64, 57, 49; `spec-intel-commands.ts` has 13.5% line coverage | maintainability | Characterisation tests for `spec-intel` first (it has almost none), then one handler per subcommand, as `context` was split this round | No CLI function over the thresholds |
| 3 | TD-02 parameter count | 47 functions | correctness | Options objects when a function is next changed | 0 |
| 4 | TD-05 CLI imports `installer` and `isolation` | 2 imports | maintainability | Move the calls behind `app` | Architecture test without the exception |
| 5 | TD-04, TD-06, TD-07 | 3 files, 10 names, 2 dev functions | maintainability, workflow | When next changed | 0 |
