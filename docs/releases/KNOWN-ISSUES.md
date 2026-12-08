# Known issues

Severity is for the announced scope of each channel. "Beta scope" means the supported commands of
[Release acceptance](RELEASE-ACCEPTANCE.md#what-supported-means). Each issue says what to do about it.

| ID | Severity | Area | Issue | Mitigation / workaround |
|---|---|---|---|---|
| KI-01 | High (by design) | Security | The policy hook checks tool calls made through the host; a program the agent starts (a test, a build script, `node -e …`) runs with your account's full rights and is not checked. | Review what the agent runs; keep secrets out of the project; use `run deliver --isolation restricted` where it works (KI-02). Stated in the [threat model](../security/THREAT-MODEL.md). Not fixable by a hook. |
| KI-02 | Medium | Isolation (experimental) | Under `--isolation restricted` on macOS, Claude Code signed in with a claude.ai subscription reports "Not logged in": the sandbox does not let it read its stored login. Observed with Claude Code 2.1.337 on 2026-12-07. | Pass an API key: `--pass-env ANTHROPIC_API_KEY` (expected to work, not verified), or deliver without isolation. |
| KI-03 | Medium | Isolation (experimental) | With network allowed (the default, and needed to reach the model), an isolated agent can still send what it can read, including the host's own API key, to the internet. | Per-host credentials limit it to that host's key; `--network deny` for work that needs no network. A domain allowlist is not available (no proxy). |
| KI-04 | Low | Setup | Every Claude Code install prints `warning W_COMMAND_SHADOWED: Skill "deploy" takes precedence over the /deploy command`. | Harmless: both come from the catalog, and the skill is the richer of the two. Nothing to do. |
| KI-05 | Medium | `plan` (experimental) | Routing misses some tasks: a bug report with no domain words gets `wf.fix-issue` with no steps (plan marked invalid); "review the last change … for bugs" is planned as a bug fix, not `/review`; product, BA, architecture, DevOps, UI/UX and documentation tasks get the right domain and steps but no workflow. | Add `--domain <id>` (for example `--domain backend`), which gives a valid plan; changed files (`--files`) help only when they fall in an area Syntra recognises (checked on 2026-12-08 with 2.2.0-preview.2: `src/add.js` in a plain project is in no area, and the plan stays invalid). Or use the installed host workflows directly (`/review`, `/fix-issue`, `/spec`, …). Measured in [Workflows](../guides/workflows.md#domains). |
| KI-06 | Medium | Codex | No signed-in Codex run was recorded this round; earlier runs observed delivery and events only partly. | Codex users: after `init`, trust the project and approve hooks with `/hooks`, then check with `syntra hosts check`. Report what fails. |
| KI-07 | Medium | Templates (experimental) | `create` templates are checked to install (no scripts), typecheck, lint, test and build, in CI and in the release matrix (see the [release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md)). Not checked: dependency audit, install scripts (Prisma, esbuild and NestJS have some; they are skipped), native mobile builds. The React Native CLI template has no `ios/` and `android/` projects: its README says how to create them. | Review the generated project and its dependencies before `npm install`; install with `--ignore-scripts` and run `npx prisma generate` where the next steps say so. |
| KI-08 | Low | Gates | A project without a linter or coverage tool gets `NOT_VERIFIED` for `gate.lint` and `gate.coverage-80`, so `gates run` exits 2. The regression gates need a per-test report; for `node --test` that needs Node 20.11 or later and a line in `.syntra/gates.json`. | Add the tools, or configure the command in `.syntra/gates.json` (the gate prints the exact line). `NOT_VERIFIED` is never turned into PASS. |
| KI-10 | Low | Release | 2.2.0-preview.1 is the first version of `create-syntra` on npm. Published with `--tag preview` on 2026-12-08, it got both `preview` and `latest`, so `npm install create-syntra` without a tag installs the preview. npm also created a placeholder version `0.0.0-stage` (two files, no code) when it created the package. | Install with the channel tag (`create-syntra@preview`). `latest` moves to the first stable release. |
| KI-11 | Low | Hosts | Claude Code installed only as the VS Code extension puts no `claude` on PATH: `diagnose` warns, and `run deliver`/`smoke:host` cannot find it. | Install the Claude Code CLI, or put the extension's bundled binary on PATH. |
| KI-12 | High (process) | Repository | `main` does not require the CI checks before a merge: PR #5 and PR #6 were merged while CI was still running (green afterwards). Read on 2026-12-08: the ruleset on `main` requires a pull request and blocks force pushes and deletion, but lists no required status check, requires 0 approvals and no code-owner review. | Owner: the steps in the [release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md#owner-actions). |
| KI-14 | High (release) | Release | Publishing is not yet bound to the repository: the `npm-release` environment that `release.yml` names does not exist (read on 2026-12-08), so the first run would create it without reviewers, and npm trusted publishing for `create-syntra` is not verified. The token used for 2.2.0-preview.1 is treated as exposed. | Owner: create and protect the environment, configure trusted publishing on npmjs.com, revoke the old token ([release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md#owner-actions)). Until then 2.2.0-preview.2 stays a release candidate. |
| KI-13 | Low | Release | A plain `npm publish --tag preview` is refused: `prepublishOnly` runs `release:check` without the channel, so the check expects `latest` and blocks the record that names `preview`. | Run `npm run release:check -- --channel preview`, then `npm publish --ignore-scripts --tag preview`, as the release workflow does. |

Fixed in 2.2.0-preview.2 (release candidate):

- A project created from the npm package had no `.gitignore` (npm leaves that file out of a package), so
  `.env` could be committed; templates now ship it as `gitignore` and `create` renames it.
- The NestJS starter failed at start-up after `npm install --ignore-scripts` (`bcrypt` has no native binding
  without its install script); the templates use `bcryptjs`.
- `npm run lint` failed in every template (no ESLint configuration) and `next lint` stopped at a prompt;
  several `test` scripts had no tests.

Fixed in 2.2.0-preview.1:

- Under `--isolation restricted` on macOS, Claude Code failed with
  `EPERM: open '/tmp/claude-<uid>'`; the sandbox now gives it a private temporary directory
  (`CLAUDE_CODE_TMPDIR`).
- A beta build would have refused the agent's own `run event` calls during `run deliver`; they are
  now let through as part of the run a person started.
