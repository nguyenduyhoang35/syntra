# Syntra two-channel readiness report

Version `2.2.0-preview.1` (and the beta build `2.2.0-beta.1` from the same code), 2026-12-07. Written
on branch `product/two-channel-readiness` from `main` at `5d136df`; merged as PR #7 (`b7cf580`, same
tree as the PR head `00cf0f2`). Nothing was published or tagged. The criteria are those of
[Release acceptance](../releases/RELEASE-ACCEPTANCE.md).

Status words: **PASS** (shown by the evidence named), **FAIL**, **NOT VERIFIED** (not checked; never
counted as PASS), **OWNER** (a decision or setting only the owner can make).

## A. Product readiness

What a new user can do without help, and how it is known.

| Step | Command | Status | Evidence |
|---|---|---|---|
| Install the package | `npm install -g <tgz> --ignore-scripts` | PASS | Global install into an empty prefix; `syntra --version` and `create-syntra --version` print `2.2.0-preview.1 (preview channel)` |
| Check the machine | `syntra diagnose` | PASS | `tests/unit/app/diagnose.test.ts`, `tests/e2e/first-run.test.ts`; from the tarball (`first-run-diagnose`) |
| Install into a project | `syntra init` | PASS | first-run e2e; from the tarball (`first-run-init`, `first-run-doctor`) |
| Work in Claude Code | `claude` with the installed configuration | PASS (2.1.337) | §C real host |
| Work in Codex | `codex`, trust, `/hooks` | NOT VERIFIED | Codex not installed on this machine ([KI-06](../releases/KNOWN-ISSUES.md)) |
| Check the work | `syntra gates run` | PASS | sample e2e; from the tarball (`first-run-gates`) |
| Undo | `rollback`, `uninstall` | PASS | `tests/installer/uninstall.test.ts`; from the tarball (`uninstall-restores-project`) |

### Workflows (W1–W6)

| Workflow | Status | Evidence |
|---|---|---|
| W1 New project (`create`, experimental) | PASS for create; template quality partly NOT VERIFIED | `create shop-api -t backend -f express -y` ran; template tests, lint, audit not run ([KI-07](../releases/KNOWN-ISSUES.md)) |
| W2 Understand an existing codebase | PASS | `tests/e2e/sample-workflows.test.ts` W2 |
| W3 Spec → implementation → evidence | PASS | sample-workflows W3 |
| W4 Bug fix with regression proof | PASS | sample-workflows W4: FAIL with the test only, PASS with the fix |
| W5 Code review | Installed; agent output NOT VERIFIED | `/review`, `$review` installed; no test grades a real review |
| W6 Multi-domain | Routing PASS for 5 domains (tested), measured for 8; misses in [KI-05](../releases/KNOWN-ISSUES.md) | sample-workflows W6; [Workflows](../guides/workflows.md#domains) |

The agent's part (writing code, tests, specs) is played by fixed edits in these tests; with a real
agent only Claude Code's delivery was observed (§C).

## B. Installation readiness

| Requirement | Status | Evidence |
|---|---|---|
| Preflight checks before writing | PASS | `init` runs `diagnose` and stops with "Nothing was written" on a FAIL (first-run e2e) |
| No silent overwrite | PASS | merge, marked sections, `<file>.syntra.new`; `diff` before; installer tests |
| Backup and atomic install | PASS | transaction journal + backups; failure undoes it (installer tests) |
| Rollback | PASS | `rollback`; refuses to discard later edits without `--force` |
| Clean uninstall | PASS | `uninstall` restores the tree byte for byte (tests and tarball check) |
| Upgrade from the previous release | PASS | 2.1.1 → `update` with 2.2.0-preview.1 → `rollback` to 2.1.1 (healthy) → `uninstall` (identical) from the packed tarballs |
| No install scripts, no network after install | PASS | `package-no-install-scripts`; [Privacy](../security/PRIVACY.md), `tests/security/network-boundary.test.ts` |
| Clear errors with a fix | PASS | every `diagnose` and `doctor` issue has a fix hint (diagnose tests) |
| Install from the tarball on Linux and Windows | PASS | CI `package` job on Ubuntu, macOS and Windows ([run](https://github.com/nguyenduyhoang35/syntra/actions/runs/47770227921)): 18 checks PASS each, from packing to first run and the beta build. `upgrade` NOT VERIFIED there (CI has no previous tarball); upgrade from 2.1.1 was verified on macOS only |
| `npm install -g` on Linux and Windows | NOT VERIFIED | Global install verified on macOS; CI installs into an empty project directory |

## C. Quality evidence

### Local runs (macOS 26.2 arm64, Node v24.21.0)

| Check | Result |
|---|---|
| Code scan before build | clean |
| `npm run build`, `typecheck`, `lint` (typed, no warnings) | PASS |
| Tests | PASS: 125 files, 1841 passed, 2 skipped, 0 failed (unit, integration, e2e, security, golden) |
| Coverage | PASS (thresholds 80 %, installer branches 95 %): statements 90.59 %, branches 80.78 %, functions 93.89 %, lines 93.86 % |
| `npm audit` (all and runtime) | 0 vulnerabilities |
| `catalog validate` | 0 errors, 0 warnings |
| `release:check -- --channel preview` | NOT READY, as expected: all 17 automated gates PASS; blocked by `ci-run` NOT_VERIFIED (no CI run of this tree), no approval record `releases/2.2.0-preview.1.json` (8 items MISSING), uncommitted changes |
| `scripts/verify-package.cjs --previous create-syntra-2.1.1.tgz` | PASS: 25 of 25 checks (package files, install scripts, secrets, clean install, both bins, first run on the sample, upgrade from 2.1.1 with rollback, uninstall identical, beta refusal and opt-in) |

New tests in this release: channel scope and gating (`channel.test.ts`, `channel-docs.test.ts` which
keeps the acceptance page and the code in step), `diagnose`, `uninstall`, first-run e2e, the sample
workflows e2e, the network boundary, `run deliver`'s own-CLI event command, foundation review status,
release-check channel gate, release workflow channel input.

### Compatibility matrix

| | Status |
|---|---|
| macOS arm64, Node 24 | PASS (all of the above) |
| Linux, Windows, macOS; Node 20, 22, 24 | PASS: CI `test` matrix on the PR head `00cf0f2` (Ubuntu and Windows on 20/22/24, macOS on 20/24), `isolation` (Ubuntu 22.04, bubblewrap) and `package` on all three ([run](https://github.com/nguyenduyhoang35/syntra/actions/runs/47770227921)) |
| Node 18 or older | Not supported; `diagnose` FAIL |
| Claude Code 2.1.337 | PASS: hook and delivery (below) |
| Codex | NOT VERIFIED |
| Cursor, Windsurf, Copilot, OpenCode, Cline | Instruction files only; NOT VERIFIED on the hosts |

### Real host: Claude Code 2.1.337 (2026-12-07)

The binary of the VS Code extension, run headless against a project installed by this version, with
the `haiku` model.

- `npm run smoke:host -- --host claude-code`: **PASS**. Delivered (exit 0), 2 step events through
  `run event`, transcript all JSON, run integrity VERIFIED, run left NOT_VERIFIED without gates (not
  self-verified).
- Policy hook probe: asked to write `.syntra/probe.txt` with the Write tool, the call was **denied** by
  `safety.runtime-state-write`; a normal file (`notes.txt`) was written. With Bash allowed,
  `echo x > .syntra/shell-probe.txt` was **denied** by `safety.runtime-state-shell-write`.
- Under `--isolation restricted` (macOS Seatbelt): first `EPERM` on `/tmp/claude-501` (fixed:
  `CLAUDE_CODE_TMPDIR`), then "Not logged in" with a subscription login ([KI-02](../releases/KNOWN-ISSUES.md)).
  **FAIL** with a subscription login; API key NOT VERIFIED.

Evidence files are kept outside the repository (`verify-two-channel/host/`) because they contain
account metadata.

## D. Security

| Area | Status |
|---|---|
| Threat model for the whole product, each control with status and evidence | Written: [THREAT-MODEL.md](../security/THREAT-MODEL.md) |
| Policy hook described as a guard rail, never as a sandbox | Yes, in README, FAQ, threat model, release notes |
| Telemetry | None; no opt-in to turn on. [PRIVACY.md](../security/PRIVACY.md) |
| Network | Only the cases in PRIVACY.md; enforced by `tests/security/network-boundary.test.ts`. The `safety.no-telemetry` policy used to name a CI setting that did not exist; corrected |
| Redaction of logs, transcripts, bug reports | Pattern-based (tested); home directory replaced in bug reports |
| `run deliver` event command | Changed from `npx create-syntra …` (could download another version) to this package's CLI |
| Packaged files, secrets, install scripts | PASS (`verify-package.cjs`, `release:check`) |
| Dependencies | 4 runtime; `npm audit` 0 |
| Independent security review | Not done (OWNER, PB-5). No sign-off is claimed here |
| Residual risks | Same-account execution without isolation (KI-01), isolated network exfiltration (KI-03), pattern-based protection, model behaviour |

## E. Release artifacts

| | Technical Preview | Private Beta |
|---|---|---|
| Version | `2.2.0-preview.1` | `2.2.0-beta.1` (built by `verify-package.cjs` from the same tree; `package.json` stays on the preview version) |
| npm dist-tag | `preview` | `beta` |
| Tarball | `create-syntra-2.2.0-preview.1.tgz`, 1,297,318 bytes, 1344 files | `create-syntra-2.2.0-beta.1.tgz` |
| SHA-256 | `c764cbe6621785c368d84fa4afac560d7a605068b77cd0db496c27552cc86aa5` | `f5c6b4b9083b216dc92744066b98abf36a8ea87bd75dde261de454e1f641b83a` |
| Release notes | [TECHNICAL-PREVIEW.md](../releases/TECHNICAL-PREVIEW.md), CHANGELOG `2.2.0-preview.1` | [PRIVATE-BETA.md](../releases/PRIVATE-BETA.md) |
| Published | No | No |

Test install, for a tester given the tarball:

```bash
shasum -a 256 create-syntra-2.2.0-preview.1.tgz      # compare with the SHA-256 above
npm install -g ./create-syntra-2.2.0-preview.1.tgz --ignore-scripts
syntra --version && cd your-project && syntra diagnose && syntra init
```

The tarball hashes change with any change to the tree; regenerate them with
`node scripts/verify-package.cjs --out <dir> --previous <old tgz>` on the commit that is released.

## F. External blockers (owner only)

1. ~~Review, commit, push, open a pull request, let CI run~~: done. PR #7, CI 12/12 green
   ([run](https://github.com/nguyenduyhoang35/syntra/actions/runs/47770227921)), merged as `b7cf580`.
2. **Require the CI checks on `main`** before merge (PB-6, [KI-12](../releases/KNOWN-ISSUES.md)): PR
   #5 and #6 were merged while CI was still running.
3. **npm**: trusted publishing for `create-syntra` from `release.yml`, tokens disallowed (PB-6).
4. ~~**Release approval** file `releases/2.2.0-preview.1.json` for the release commit (TP-9)~~: done,
   PR #10 merged as `d18431d`; `release:check -- --channel preview` READY on it.
5. ~~**Publish**~~: done 2026-12-08 from the maintainer's machine with the workflow's steps
   ([checklist §3, First publish](../v2/13-release-checklist.md#first-publish)), from `d18431d`
   (PR #10 merged; same tree as the approved release commit). npm shasum
   `6b1d7a1feee3238624c8b8f009d4a660d9b9de20`; `preview` and `latest` both point at 2.2.0-preview.1
   ([KI-10](../releases/KNOWN-ISSUES.md)). Trusted publishing (item 3) is set up next; later releases
   use the release workflow.
6. For the Private Beta: an **independent security review** (PB-5); a **signed-in Codex run** if
   Codex is announced (PB-3, or announce Claude Code only); set the version to `2.2.0-beta.1` and run
   the criteria again on it.
7. Optional: enable GitHub private vulnerability reporting (SECURITY.md describes the workaround).

## G. Verdicts

| | Verdict | Why |
|---|---|---|
| **Technical Preview** | **NOT READY** to publish | Everything the code can show passes locally: tests, coverage, lint, audit, package verification, upgrade and uninstall, Claude Code on a real host. TP-1 is now met by CI (12/12 green on the PR, merged as `b7cf580`). Missing: the owner's approval record and npm publishing setup (TP-9, F3–F5). Handing the tarball above to a few testers by hand is possible now; that is not a release. |
| **Private Beta** | **NOT READY** | Everything above, plus: no independent security review (PB-5), branch protection and trusted publishing not set (PB-6), no signed-in Codex run (PB-3; or announce Claude Code only), and the criteria not yet run on a `2.2.0-beta.1` version (PB-8). |
| **Owner personal use** | **READY**, within limits | On macOS with Node 20+ and Claude Code: `diagnose`, `init`, `diff`, `update`, `doctor`, `rollback`, `uninstall`, `gates run` (including regression proof), and the installed `/spec` … `/review` workflows. Shown from the tarball and on Claude Code 2.1.337. Not covered: Codex (unverified), `--isolation restricted` with a subscription login (fails, KI-02), experimental commands (work, may change). Linux and Windows pass CI but were not used by hand. The policy hook is a guard rail: review what the agent runs (KI-01). |

