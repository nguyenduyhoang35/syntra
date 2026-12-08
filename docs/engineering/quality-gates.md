# Maintainability Quality Gates

`gate.maintainability` measures TypeScript and JavaScript sources and fails when a finding is **new** or **worse**
than the value accepted for it, or, given a base revision, when the baseline grew without an approval. It reads
files and git objects only and runs no project command. No profile requires it, but once a project keeps
`.syntra/maintainability.json` it is a required gate of `gates run`, so skipping it leaves the run NOT_VERIFIED.
Code: `src/core/maintainability/` (measurement, ratchet, settings) and `src/quality/maintainability-gate.ts`.

## Rules

| Rule | Measures | Default limit |
|---|---|---|
| `function-length` | Lines of a function, method or arrow function, from its first to its last line | 60 |
| `cyclomatic-complexity` | 1 + branches (`if`, loops, `case`, `catch`, `?:`) + `&&`, `\|\|`, `??`; nested functions are measured on their own | 15 |
| `nesting-depth` | Deepest block nesting; `else if` does not add a level | 4 |
| `parameter-count` | Parameters, not counting a `this` parameter | 4 |
| `file-length` | Lines of a file | 500 |
| `explicit-any` | Occurrences of `any` in a function | any occurrence |
| `swallowed-error` | A `catch` with an empty block and no comment | any occurrence |
| `unexplained-suppression` | `eslint-disable` without ` -- reason`, `@ts-expect-error` without a description, any `@ts-ignore` | any occurrence |
| `untracked-todo` | TODO, FIXME, HACK or XXX in a comment without `#n`, a URL or an id like `TD-3` | any occurrence |
| `generic-name` | A file, directory or function named `utils`, `helpers`, `misc`, `process`, `handle`, `result`, … | any occurrence |
| `import-cycle` | Files that import each other at runtime (type-only imports excluded), reported once per cycle | any cycle |
| `duplicate-function` | Functions in different places with the same body after normalising whitespace and comments | functions of 8 lines or more |
| `weakened-test` | In test files: `.skip`, `.only`, `.todo`, `xit`/`xdescribe`/`fit`, `skipIf(true)`/`runIf(false)`, `expect(<literal>)`, and an equality matcher comparing a plain reference with itself (`expect(x).toBe(x)`, `toEqual`, `toStrictEqual`; calls such as `expect(f()).toBe(f())` are not flagged, since they may differ) | any occurrence |
| `unused-export` | A named export that no measured file uses (the name occurs only in its own declaration); files matching `entryPoints` are skipped | any occurrence |

A finding is identified by **rule, file and symbol** (`Class.method`, `outer.(anonymous 2)`, `(file)`), never by
line number, so moving code does not make accepted debt look new.

## Settings: `.syntra/maintainability.json`

```json
{
  "files": ["src/**/*.ts"],
  "exclude": ["**/*.d.ts", "**/dist/**"],
  "thresholds": { "functionLines": 60, "cyclomaticComplexity": 15, "nestingDepth": 4, "parameters": 4, "fileLines": 500, "duplicateMinLines": 8 },
  "overrides": [{ "files": ["tests/**"], "thresholds": { "functionLines": 300, "fileLines": 1200 } }],
  "tests": ["**/*.test.*", "**/*.spec.*", "**/__tests__/**"],
  "entryPoints": ["**/index.*", "**/main.*", "**/*.config.*", "**/page.*", "**/layout.*", "**/route.*", "**/middleware.*", "**/bin/**"],
  "protected": [".github/workflows/**", ".github/CODEOWNERS"],
  "accepted": [
    { "rule": "function-length", "file": "src/app/runs.ts", "symbol": "runHost", "value": 137, "kind": "debt", "reason": "…", "ref": "TD-03" }
  ]
}
```

- `overrides` set limits by module type (tests, generated code); later entries win.
- `tests` are the files `weakened-test` reads and whose cases and assertions are counted against the base.
- `entryPoints` are files whose exports code outside the project imports; `unused-export` skips them.
- `protected` lists files whose every change is growth (default: workflows and CODEOWNERS); see
  [baseline protection](#baseline-protection). Who may approve lives in `.syntra/allowed_signers`, approvals in
  `.syntra/approvals/`. The retired keys `approvers` and `approvals` make the file invalid, with a message saying
  where they moved.
- An invalid file (bad JSON, unknown rule, threshold not a positive integer, an accepted entry whose reason is
  missing, a placeholder such as `n/a` or `todo`, or under three words) makes the gate **NOT_VERIFIED**, never PASS.
- The gate lists sources with `git ls-files` (tracked and untracked, not ignored), or walks the tree outside
  `.git` and `node_modules` when the project is not a git work tree. No directory is skipped by name.
- No file: defaults apply and every finding is new.

## Accepted findings and the ratchet

| Kind | Meaning | Reason required |
|---|---|---|
| `debt` | Known problem, recorded when the gate was adopted or agreed later; must not grow | Yes, via `--accept --reason` (at least three words) |
| `exemption` | Deliberate design choice (a documented `shared` module) | Yes |
| `false-positive` | The rule misreads the code | Yes |

| Measured against accepted | Status | Gate |
|---|---|---|
| No accepted entry | `new` | FAIL |
| Higher than the accepted value | `worsened` | FAIL |
| At or below the accepted value | `debt` / `exemption` / `false-positive` | PASS |
| Accepted entry lower or gone | listed as improved | PASS, suggests `--tighten` |

## Baseline protection

Without a base revision the gate compares the code with the accepted list only, so whoever edits the settings
file controls the result. Given a base (`--base <ref>`, or `SYNTRA_MAINTAINABILITY_BASE` for `gates run`), the gate
also reads the settings, the tests, the protected files and the allowed signers of that revision from git and
lists the **growth**:

| Growth | Example line |
|---|---|
| An accepted entry added, raised or reclassified | `raised function-length\|src/a.ts\|build 73 → 83`, `reclassified … debt → exemption` |
| A setting loosened | `threshold functionLines 60 → 200`, `override added …`, `files removed src/**`, `exclude added …`, `tests removed …`, `genericNames removed …`, `entryPoints added …`, `protected removed …` |
| A protected file changed, added or removed | `protected .github/workflows/ci.yml 3f2a… → 9c41…` |
| A signer added to `.syntra/allowed_signers` | `signer added alice SHA256:…` |
| Fewer tests or assertions in the `tests` files | `test cases 120 → 118`, `test assertions 410 → 402` |
| More sources excluded by `exclude` | `excluded sources 1 → 3` |

### Signed approvals

Growth fails the gate unless a file in `.syntra/approvals/` approves it. An approval is a JSON file holding a
payload and an SSH signature (`ssh-keygen -Y sign`, namespace `syntra-maintainability-approval`) over that
payload. The payload binds:

| Field | Bound to |
|---|---|
| `repository` | `host/owner/name` (from `GITHUB_REPOSITORY` in Actions, else the `origin` remote, or `--repository`) |
| `base` | the full commit id the growth is measured against |
| `candidate` | the full commit id the person reviewed |
| `growth`, `items` | `sha256` of the growth lines, and how many there are |
| `by`, `at`, `reason` | the signer principal, the time, and why (at least three words, no placeholder) |

An approval counts only when all of these hold:

- its digest equals the growth digest now (any further change gives a different digest);
- its repository and base equal the ones under check (no replay into another repository or onto another base);
- the candidate is the reviewed commit, or that commit plus later commits that change only `.syntra/approvals/`;
  a working tree with other uncommitted changes is never covered;
- the signature verifies for `by` against the **trust root**, which the candidate cannot change:
  - **change**: the base revision has `.syntra/allowed_signers`, and the signer must be listed there. Signers the
    candidate adds are growth themselves, approved by a signer already listed on the base.
  - **bootstrap**: the base has no `.syntra/allowed_signers` (first adoption). Keys come from outside the
    repository (`--trust-root <file>`, in CI the repository owner's SSH signing keys published on GitHub), and
    the candidate must add `.syntra/allowed_signers` so that later changes have someone to approve them.

A name, an environment variable or a file the candidate writes never decides who approves. When the signature
cannot be checked (no `ssh-keygen` 8.2 or later, unknown repository identity) or the base cannot be read, the gate
is **NOT_VERIFIED**, never PASS. A malformed approval file is an error, not skipped.

A person approves from their own terminal; `ssh-keygen` asks for the key's passphrase or touch:

```bash
npx create-syntra foundation maintainability --approve --base origin/main --by alice --key ~/.ssh/id_ed25519_signing --reason "why"
git add .syntra/approvals/ && git commit -m "chore: approve maintainability growth"   # only the approval file
```

`--approve` refuses when there is no growth, when it is already approved, when the working tree has uncommitted
changes outside `.syntra/approvals/`, or when the repository identity is unknown.

### Trusted CI

`.github/workflows/maintainability.yml` runs on `pull_request_target`, so the workflow file and the checker come
from the target branch, never from the pull request:

1. Check out the base commit into `trusted/` and build Syntra there.
2. Fetch the base and head commits into an empty repository as objects; nothing from the pull request is
   installed, built or run. The checker reads sources, settings and approvals from git objects
   (`--candidate <sha>`) and parses with its own TypeScript, never the candidate's.
3. Read the owner's SSH signing keys from the GitHub API as the bootstrap trust root.
4. Fail on growth without a valid approval, and report NOT_VERIFIED when anything cannot be measured.

The job has `contents: read` only, actions are pinned by commit, and inputs reach the script through environment
variables, not expression interpolation.

What still needs GitHub settings, since code cannot enforce it:

| Setting | Why |
|---|---|
| Ruleset on `main`: required status check `maintainability baseline (trusted)` from GitHub Actions | Otherwise a failing check does not block the merge |
| Ruleset on `main`: require code-owner review | `.github/CODEOWNERS` names the owner for the gate source, tests, workflows, settings and register, but only a rule makes that review required |
| SSH signing key on the owner's GitHub account | The bootstrap trust root CI reads |

Known limits: on a personal repository, a workflow added by a pull request can post a check with the same name,
so the required check must be bound to the GitHub Actions app and reviewed together with code-owner review of
`.github/`. The pull request that adds `maintainability.yml` is not checked by it, because the target branch does
not have it yet; that one pull request needs the owner's manual review.

What keeps an agent from approving its own growth:

| Layer | Where |
|---|---|
| Approvals need a private key the agent does not hold, checked against keys the candidate cannot change | `src/core/maintainability/approval.ts` |
| The checker and workflow come from the base | `.github/workflows/maintainability.yml` |
| The agent may not write `.syntra/**` (file tools or shell) | `safety.runtime-state-write`, `safety.runtime-state-shell-write` |
| `--accept` and `--approve` ask the person | `project.maintainability-baseline` (default project policy) |
| The owner reviews the gate, its settings and the register | `.github/CODEOWNERS`, with a ruleset requiring code-owner review |

The policies are a guard for agents that run under Syntra, not a security boundary. The signature and the trusted
workflow are what an agent cannot get around in the same pull request; they hold only as long as the agent has no
access to a listed private key.

## Commands

```bash
npx create-syntra foundation maintainability [--base <ref>]        # report; exit 0 pass, 1 fail, 2 not verified
npx create-syntra foundation maintainability --base <sha> --candidate <sha> --repository host/owner/name [--trust-root file]   # CI: read everything from git objects
npx create-syntra foundation maintainability --tighten             # lower or remove accepted values that improved
npx create-syntra foundation maintainability --accept --reason "why" [--ref TD-n]   # record new/worse as debt
npx create-syntra foundation maintainability --approve --base <ref> --by <principal> --key <ssh-key> --reason "why"   # a person signs the growth
npx create-syntra gates run --gate gate.maintainability            # as a gate, with evidence (summary.json)
```

`--tighten` never adds or raises an entry. `--accept` and `--approve` refuse without a reason; the three actions
do not go together.

## Adopting the gate

1. Measure first: `foundation maintainability`. Read the findings before accepting any.
2. Fix what is cheap now. Set overrides by module type, not by file, and only where the type justifies it.
3. Record the rest as debt with a reason and a register id, grouped by plan (`--accept --reason … --ref TD-n`).
4. Add a [register](tech-debt-register.md) entry per id: scope, count, plan, exit condition.
5. Run the gate in review. When work improves a finding, `--tighten` in the same change.

## Limits of the measurement

- TypeScript and JavaScript only, parsed with the project's `typescript` package (or the one next to Syntra);
  without it the gate is NOT_VERIFIED.
- Local variable names are not checked: measured on this repository, 166 generic locals (`item`, `result`,
  `value`), nearly all loop variables or one-line results, so a rule would be mostly noise. Review covers them.
- `unused-export` matches names, not bindings: a name reused elsewhere hides a dead export, and an export used
  only through a string (dynamic import, reflection) is reported; list such files in `entryPoints`.
- `weakened-test` sees switched-off tests and constant assertions, not weaker assertions (`toBe` → `toBeDefined`,
  `expect(x).toBe(x)`); the base totals catch deleted tests and assertions, not changed ones.
- Files over 1 MiB are not parsed; they are reported by length.
- Without a base revision, edits to the settings file are not detected; CI provides the base.

## External findings: `gate.findings`

`gate.findings` applies the same ratchet to the results of any tool that writes SARIF 2.1.0: a linter, a static
analyser, or a checker a project writes for its own conventions. It is opt-in and built in; it runs the configured
command, if any, then reads the report.

```json
{
  "required": ["gate.findings"],
  "gates": { "gate.findings": { "command": "node tools/check.mjs --sarif .syntra/reports/findings.sarif", "artifact": ".syntra/reports/findings.sarif" } }
}
```

What it reads, from every run of every SARIF file the artifact path or glob names:

| Field | Use |
|---|---|
| `version` | Must be `"2.1.0"`; anything else is NOT_VERIFIED |
| `results[].ruleId` (or `rule.id`) | Required |
| `results[].level` | `error`, `warning`, `note` or `none`; absent means `warning` |
| `locations[0].physicalLocation.artifactLocation.uri` | Repository-relative path; `file://` URIs under the project are made relative |
| `locations[0].physicalLocation.region.startLine` | The flagged line |
| `message.text` | Shown in the report |
| `suppressions` | A result suppressed in source is skipped, unless the suppression is `rejected` or `underReview` |

Each finding gets a fingerprint from its rule, its file and the text of the flagged line with whitespace collapsed
(the message when the line cannot be read), numbered when the same key occurs more than once in a file. Moving a
line or re-indenting it keeps the fingerprint; editing the line makes it a new finding.

| Outcome | When |
|---|---|
| PASS | Every finding is in `.syntra/findings-baseline.json` at the same or a lower level; fixed ones are counted |
| FAIL | A finding is new, or more severe than its baseline entry (the first 10 are listed as `file:line [rule] message`); or, given a base revision, the baseline grew without a signed approval |
| NOT_VERIFIED | No report, a report that is not SARIF 2.1.0, an invalid baseline, a configured command that did not start, was not found, timed out or did not rewrite the report |

A non-zero exit of the configured command is not a failure in itself: linters exit 1 when they find something.

Baseline growth follows [Baseline protection](#baseline-protection): given a base revision (`gates["gate.findings"].base`,
`SYNTRA_FINDINGS_BASE`, or `--base`), entries the baseline adds or makes more severe, and signers added to
`.syntra/allowed_signers`, are growth. Growth passes only with an approval under `.syntra/approvals/` signed by a key
the base lists (or the trust root, for the first one), for this repository, base and candidate. Removing entries is
not growth.

```bash
npx create-syntra gates findings check [--base <ref>]                       # report; exit 0 pass, 1 fail, 2 not verified
npx create-syntra gates findings baseline                                   # accept the current findings
npx create-syntra gates findings approve --base <ref> --by <principal> --key <ssh-key> --reason "why"   # a person signs the growth
npx create-syntra gates run --gate gate.findings                            # as a gate, with evidence (summary.json)
```

The default project policy asks the person before `foundation maintainability --accept|--approve`; it does not yet
name `gates findings baseline|approve`. The signature, not the policy, is what an agent cannot get around.

