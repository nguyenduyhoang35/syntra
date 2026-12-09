# Quick Start

From nothing to your first checked piece of work in about ten minutes. You need Node.js 20 or later,
git, and Claude Code or Codex.

## 1. Install Syntra

Pick one:

```bash
# Once published (Technical Preview channel):
npm install -g create-syntra@preview

# Before publication, from the tarball you were given:
npm install -g ./create-syntra-2.2.0-preview.4.tgz --ignore-scripts

# From source:
git clone https://github.com/nguyenduyhoang35/syntra.git && cd syntra
npm ci --ignore-scripts && npm run build
alias syntra="node $PWD/bin/cli.js"
```

```bash
syntra --version          # create-syntra 2.2.0-preview.4 (preview channel)
```

The package installs two names for the same program, `syntra` and `create-syntra`. With `npx`, use
`npx create-syntra@preview <command>`. Do not run `npx syntra`: that npm name belongs to an unrelated
package.

## 2. Check your machine

```bash
cd your-project            # a git repository; commit or stash your work first
syntra diagnose
```

Every line is PASS, INFO, WARN or FAIL, and each problem comes with what to do. A FAIL (for example
Node.js too old) must be fixed first; warnings can wait.

## 3. Install into your project

```bash
syntra init
```

`init` runs the same checks, proposes the hosts it found on your PATH (Claude Code, Codex or both),
lists every file it will create or change, and asks before writing anything. Your own files are never
overwritten: settings are merged, instructions go in a marked section, and if a file you wrote is in
the way the new version is written next to it. Everything is recorded in `.syntra/manifest.json`;
commit it with the new files.

Non-interactive: `syntra init --adapter claude-code,codex --yes`.

## 4. Work with your agent

**Claude Code:** run `claude` in the project. Try `/spec` for a new feature, `/fix-issue` for a bug,
`/review` before you commit. The rules and skills load by themselves when they apply.

**Codex:** run `codex` in the project, trust it, and approve its hooks with `/hooks` (Codex loads
project configuration only in trusted projects). The workflows are skills: `$spec`, `$plan`,
`$review`, …

In both, the policy hook asks you before destructive or publishing commands (`rm -rf`,
`git push --force`, `npm publish`, `DROP TABLE`, …) and blocks writing a known credential format.

## 5. Check the work

```bash
syntra gates run
```

Runs your project's own build, tests, lint, coverage and dependency audit, and keeps the evidence under
`.syntra/runs/`. Exit 0 is PASS, 1 FAIL, 2 NOT_VERIFIED (a tool the project does not have, such as a
linter, is reported as NOT_VERIFIED, never as a pass).

For a bug fix, prove it:

```bash
syntra gates run --gate gate.regression-proof,gate.no-regression
```

## 6. Undo

```bash
syntra rollback            # the last setup or update
syntra uninstall           # everything: the project as it was before the first setup
```

## Several repositories in one folder

If your repositories sit side by side (`api-service/`, `web-app/`), run the same steps once from the
folder that holds them (experimental):

```bash
syntra workspace diff      # each repository's plan
syntra workspace setup     # asks once, then sets up each repository on its own
syntra workspace doctor
```

Each repository stays its own project; see [Workspaces](../guides/cli-reference.md#workspaces-many-repositories-in-one-folder-experimental).

## Try it on the sample project

The repository has a small orders API with a real bug to fix: [examples/orders-api](../../examples/orders-api/README.md).
[Your first project](FIRST-PROJECT.md) walks through it: understand the code, fix the bug with a
regression test, and take a feature from requirement to verified evidence.

## Next

- [Installation guide](INSTALLATION.md): what `init` changes, and why
- [Workflows](../guides/workflows.md): which workflow fits which job, and how far each is verified
- [Troubleshooting](TROUBLESHOOTING.md) · [FAQ](FAQ.md) · [Feedback](FEEDBACK.md)
