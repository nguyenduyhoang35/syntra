# 13. Release checklist (W2.2-08)

A release is READY only when every automated gate passes, every owner approval in
`releases/<version>.json` is valid for this version and release candidate, and the working tree is
clean. `npm run release:check` measures the gates and reads the approvals (`-- --json` for the
`release-check/v2` report); `npm publish` runs the same check through `prepublishOnly` and stops
unless it is READY.

A gate that could not run (for example `npm audit` without network, or the CI run when `gh` cannot
reach GitHub) is NOT_VERIFIED, which is not a pass. Approvals are written by the people who give them,
in a reviewed change, never by the script or an agent.

The ticked list S1–S11 in §4 belongs to the releases up to 2.1.1. The check reports it as history and
does not read it as approval for any release.

## 1. Automated gates

| Gate | Checks | Source |
|---|---|---|
| `build` | `npm run build` | — |
| `typecheck` | `npm run typecheck` | [typescript rules](../../catalog/rules/rule.typescript-patterns.md) |
| `lint` | `npm run lint` (no warnings) | — |
| `tests` | `npm run test:coverage`: every test passes, coverage thresholds met | [09 §2](09-testing-and-benchmark-strategy.md) |
| `catalog` | The bundled catalog validates | FR-17 ([04](04-product-specification.md)) |
| `eval-regressions` | No regression against `benchmarks/eval/baseline.json` | W2.2-06 |
| `audit` | `npm audit`: no high or critical advisory | [security rules](../../catalog/rules/rule.security.md) |
| `cli-version` | `--version` prints the package version | — |
| `package-contents` | `npm pack --dry-run`: `package.json`, `README.md`, `LICENSE`, `bin/cli.js`, `dist/`, `catalog/schemas/` present; no environment file (`.env.example` allowed), key material, tests, coverage, run state, or local settings | — |
| `package-secrets` | High-confidence secret rules over every published text file; example connection strings to `localhost`, `127.0.0.1` or an upper-case placeholder host are not credentials | [security rules](../../catalog/rules/rule.security.md) |
| `docs-links` | Every relative link in README, CHANGELOG, `docs/` and `benchmarks/` points to a file in the repository | — |
| `engines` | The lowest Node version in `engines.node` is one the CI matrix tests | OQ-07 ([10](10-architecture-decisions.md)) |
| `package-committed` | Every published file outside `dist/` is tracked in git, so a file under an ignored folder (`build/`, `tmp/`, `*.log`) cannot ship without review | — |
| `changelog` | `CHANGELOG.md` has a heading for the package version with release notes under it | — |
| `version` | `package-lock.json` names the same version as `package.json` | — |
| `ci-run` | The CI run named in the approval record, read from GitHub with `gh api`: the `CI` workflow from `.github/workflows/ci.yml` (another file named `CI` does not count), of this repository, on the candidate commit, from a `push` or `workflow_dispatch` event, completed with every job successful | — |

## 2. Owner approval for each release

Each version has its own record, `releases/<version>.json` (schema
[`release-approval`](../../catalog/schemas/release-approval.schema.json)). It is not published in the
npm package. The check reads it from the release commit (`HEAD`), not from the disk, and refuses it
when:

- it is missing or not committed, or names another package, version or dist-tag (a prerelease cannot go to `latest`;
  the tag must be the one `npm publish` would use: the `--channel` given to the check, which the
  release workflow passes to `npm publish --tag`, else `publishConfig.tag`, else `latest`);
- the candidate commit is not in this repository, is not in the history of the release commit, or
  any file other than the record changed since it (renames count as a deletion and an addition);
- an item below has no approval, two approvals, a placeholder name (`TBD`, `n/a`, empty) or a role
  name instead of a person (`Maintainer`, `me`), a role other than the item's owner, a placeholder
  statement, a time that is not a real date (`2026-02-30`), an approval dated before the candidate
  commit or after the check ran, or the record names an item that is not on the list;
- one person approves for more than one role and `singleApproverNote` does not say so. With the note,
  the check passes but reports separation of duties as `NOT_MET` and prints the note;
- the CI run it names fails the `ci-run` gate.

The required items are fixed in [`src/app/release-approval.ts`](../../src/app/release-approval.ts), so
changing them is a reviewed code change:

| Item | What the approval confirms | Owner |
|---|---|---|
| `version` | Version and npm dist-tag chosen; `package.json`, the CHANGELOG heading and the record agree | Maintainer |
| `release-notes` | The CHANGELOG section lists the behaviour changes and the known limitations (NOT_VERIFIED and PARTIAL items) | Maintainer |
| `ci` | CI passed on the release candidate for every job of the matrix | Maintainer |
| `security` | Changes since the last release to the policy hook, runtime isolation and foundation policy are reviewed, or the release notes state they are not | Maintainer |
| `isolation` | ADR-017 accepted, or the release notes state that `restricted` is a preview | Product Owner |
| `host-delivery` | Delivery verified with installed Claude Code and Codex CLIs, or the release notes state what is not verified | Implementer with access to both CLIs |
| `evaluation` | Routing and benchmark figures reviewed by a second person, or the release notes call them development-set figures | Product Owner |
| `support-window` | The support window for earlier versions is stated in the release notes or `SECURITY.md` | Maintainer |

### Steps

1. Merge the release candidate to `main` and wait for the `CI` run of that commit to finish.
2. Print a skeleton bound to the current commit:
   `npm run build && node dist/app/release-check.js --approval-template > releases/<version>.json`.
   Every approval in it is empty and the CI run id is `0`, so it fails until people fill it in.
3. Put the run id of the `CI` workflow on the candidate in `ci`. Each owner fills in their item with
   their name, role, the time (ISO 8601) and a statement of what they checked or which release-notes
   condition is met.
4. Commit only that file on top of the candidate, in a reviewed pull request. The commit that adds it
   is the release commit; nothing else may change.
5. Run `npm run release:check` on the release commit with `gh` signed in, then `npm publish`.

Who signed what, and when, is in the record; who committed and reviewed it is in the git history and
the pull request. The record is only as strong as that review: with no required approval on `main`,
one person can write every approval. The check makes that visible (separation of duties `NOT_MET`),
it cannot prevent it.

## 3. Publish path and what enforces each control

`prepublishOnly` runs the release check for a plain `npm publish`, but not for `npm publish
--ignore-scripts`, for publishing a tarball, or for a copy of the package with the script removed.
Code cannot close those paths; npm settings can. The repository has a publish workflow,
[`.github/workflows/release.yml`](../../.github/workflows/release.yml): started by hand from `main`,
in the environment `npm-release`, it installs without scripts, runs `npm run release:check` and then
`npm publish --provenance`. It does nothing until npm is configured.

| Control | Enforced by | What a maintainer with admin rights can still do |
|---|---|---|
| Release check: gates, approval record bound to version, candidate and CI run | Code (`release:check`, `prepublishOnly`, the publish workflow) | Edit the code or the record in a commit; skip the script when publishing from a laptop |
| CI run read from GitHub, not from the record | Code + GitHub (`gh api`) | Re-run or change the workflow in a reviewed commit |
| Review of the record and of code changes | GitHub ruleset on `main` (approvals, required checks) | Merge without review while the ruleset requires none ([proposal](../audits/SYNTRA-BRANCH-PROTECTION-PROPOSAL.md)) |
| Who may approve the publish workflow | GitHub environment `npm-release` (required reviewers) | Approve their own run unless "prevent self-review" is set and a second reviewer exists |
| Publishing only from the workflow | npm: trusted publisher bound to this repository, `release.yml` and `npm-release`; publishing access "require 2FA and disallow tokens" | Change the npm settings (npm account owner) |
| Approvals name real people who checked what they say | Honesty of the people named, and the pull request review | Write any name |

### First publish

`create-syntra` has no version on npm before 2.2.0-preview.1. Trusted publishing is set up on the
package's settings page, which exists only after a first publish, so the first version is published
from the maintainer's machine, on a clean checkout of the merged release commit on `main`:

```bash
npm ci --ignore-scripts
npm run release:check -- --channel preview
npm publish --ignore-scripts --tag preview
```

These are the workflow's steps. A plain `npm publish --tag preview` is refused, because
`prepublishOnly` runs the check without the channel ([KI-13](../releases/KNOWN-ISSUES.md)). Then
record `npm dist-tag ls create-syntra`. For 2.2.0-preview.1 (2026-12-08) npm set both `preview`
and `latest` to it, and added a placeholder `0.0.0-stage` ([KI-10](../releases/KNOWN-ISSUES.md)).

### Owner steps to make the workflow the only publish path

1. GitHub, Settings › Environments: create `npm-release`, add required reviewers, enable "prevent
   self-review" once a second reviewer exists, and limit deployment branches to `main`.
2. After the first publish: npmjs.com, package `create-syntra` › Settings › Trusted publishing: add
   GitHub Actions with owner `nguyenduyhoang35`, repository `syntra`, workflow `release.yml`,
   environment `npm-release`.
3. Same page, Publishing access: "Require two-factor authentication and disallow tokens". Revoke any
   automation tokens that can publish this package.
4. Later releases: merge the record (§2), then Actions › Release › Run workflow on `main`.

## 4. Sign-off of earlier releases (history, not approval)

The list below is the record of the releases from 2.0.0-alpha.0 to 2.1.1, kept as it was signed. It
cites documents and steps that no longer exist (07, 14, migration paths A–D) and is not read as
approval for any release.

- [x] **S1** Release version and npm dist-tag chosen (07 §6: `2.0.0-alpha.N` on `next`), package.json and the CHANGELOG heading updated — owner: Maintainer
- [x] **S2** Minimum Node version decided (OQ-07) and `engines.node` aligned with the CI matrix — owner: Maintainer
- [x] **S3** CI green on the release commit for every OS and Node version of the matrix — owner: Maintainer
- [x] **S4** ADR-017 Runtime Isolation accepted, or the release notes state it is proposed and `restricted` is a preview — owner: Product Owner
- [x] **S5** Delivery verified with installed Claude Code and Codex CLIs (W2.0-15: stream events, token usage, tool calls), or the release notes state it is not verified — owner: Implementer with access to both CLIs
- [x] **S6** Migration paths A to D verified on fixtures (07 §7) — owner: Implementer
- [x] **S7** Benchmark run (W2.2-02, W2.2-03), or the release notes state that every V1-vs-V2 hypothesis is unverified — owner: Product Owner
- [x] **S8** Evaluation set labelled by a second reviewer with a held-out split (09 §4), or the release notes call the routing figures development-set figures — owner: Maintainer and reviewer
- [x] **S9** Support window for 1.x decided (OQ-08) — owner: Maintainer
- [x] **S10** Package and directory names decided (OQ-02) — owner: Maintainer
- [x] **S11** Release notes list the behaviour changes of 07 §3 and the known limitations (NOT_VERIFIED and PARTIAL items of 08 §8); draft in 14 (deleted by ADR-031) — owner: Maintainer

### Sign-off record

S1–S11 were signed on 2026-11-25 by Hoang Nguyen, maintainer of the package, who stated that he signs
every item, including those owned by the Product Owner and the reviewer, on their behalf. The
release is `2.0.0-alpha.0` on the npm dist-tag `next`, from `main` at the merge of #23 (CI green on
every job of the matrix). Items met through their release-notes condition, not through the full
verification:

| Item | Signed on |
|---|---|
| S4 | Release notes state ADR-017 is proposed and `restricted` is a preview (ADR-017 stays proposed) |
| S5 | Claude Code verified on 2.1.332; Codex partly verified and stated as such in the release notes |
| S7 | No benchmark run; release notes state every V1-vs-V2 hypothesis is unverified |
| S8 | No second reviewer yet; release notes call the routing figures development-set figures |
| S9, S10 | The proposed answers to OQ-08 and OQ-02 in [10 §5](10-architecture-decisions.md#5-open-questions), approved as written |

#### 2.0.0 on `latest` (2026-11-25)

Later the same day, after 2.0.0-alpha.0 was published on `next`, the maintainer chose to release
**2.0.0 on `latest`** without a beta. He signed S1 again for that version and tag; the other items
stand as signed above, with the same release-notes conditions. Not done before this release, and
stated in the release notes: a signed-in Codex run, a benchmark run, ADR-017 acceptance, a second
reviewer, and the decisions D-1b, D-6 and D-9 of [15](15-eval-benchmark-review.md). The 1.x support
window of OQ-08 starts with this release: security fixes until 2027-05-25.

#### 2.1.1 on `latest` (2026-11-26)

2.0.0-alpha.0, 2.0.0 and 2.1.0 were removed from npm on 2026-11-25 at 21:44 UTC, and their numbers
cannot be reused. The maintainer asked for the release again ("lại"): **2.1.1** carries the content of
2.1.0 with the README rewrite and the new repository links. The items stand as signed for 2.0.0.

#### 2.1.0 on `latest` (2026-11-25)

The maintainer instructed the release of **2.1.0** ("phát hành 2.1.0"): language packs (#26) and gates
for every stack (#27), no breaking change. The items stand as signed for 2.0.0, with the same
release-notes conditions; the 2.1.0 limitations are in the CHANGELOG.

### Evidence on 2026-11-25 (branch `release/v2.0.0-alpha.0`)

Gates: run `npm run release:check` on the release commit; the result of this branch is in its pull
request. Sign-off: no item is ticked here. Each row says what the evidence shows, so the owner only
has to confirm and tick it.

| Item | Evidence state | What the owner still does |
|---|---|---|
| S1 | Prepared: `package.json` 2.0.0-alpha.0 with `publishConfig.tag` `next` (a guard against publishing to `latest`), CHANGELOG heading `[2.0.0-alpha.0]`. npm today: `latest` = 1.6.1, no `next` tag | Confirm the version and tag; tick |
| S2 | VERIFIED: `engines.node` `>=20.0.0`, CI matrix 20/22/24, gate `engines` PASS | Tick |
| S3 | NOT_VERIFIED until CI runs on the release commit (the commit that is published, after merge) | Check CI on that commit; tick |
| S4 | Release notes state ADR-017 is proposed and `restricted` is a preview: condition met. ADR-017 has a recommended acceptance text ([10](10-architecture-decisions.md#adr-017-runtime-isolation-w22-09)) | Product Owner: accept ADR-017 with the stated limits, or leave the release-notes wording; tick |
| S5 | Claude Code: VERIFIED on 2.1.332 (delivery, events, usage, tool calls, cost, permissions). Codex: PARTIAL on 0.172.0 without an account (start, failure, timeout, Ctrl-C, transcript, integrity); release notes state what is not verified: condition met | Optionally run `codex login`, then `npm run smoke:host -- --host codex`; tick |
| S6 | VERIFIED: paths A–D in `tests/e2e/setup.test.ts` and `tests/e2e/migration-paths.test.ts` | Tick |
| S7 | Not run (it uses model quota). Release notes state every V1-vs-V2 hypothesis is unverified: condition met. Plan: `npm run bench -- --dry-run` (324 trials, 72 h worst case) | Product Owner: tick on the release-notes condition, or approve a calibration run and then the full run |
| S8 | No human second reviewer yet; an AI first review is in [15](15-eval-benchmark-review.md). Release notes call the routing figures development-set figures: condition met | Maintainer and reviewer: tick on the release-notes condition; the full review stays open for the benchmark |
| S9 | Proposed answer in [10 §5 OQ-08](10-architecture-decisions.md#5-open-questions) | Maintainer: approve or change; tick |
| S10 | Proposed answer in [10 §5 OQ-02](10-architecture-decisions.md#5-open-questions): keep both names | Maintainer: approve or change; tick |
| S11 | Release notes checked against 07 §3 (all behaviour changes listed) and the PARTIAL items of 08 §8 (Codex, isolation, benchmark, KPIs, routing set, costs, V1 adoption, Codex trust, database switches) | Maintainer: read 14 (deleted by ADR-031) against the release commit; tick |
