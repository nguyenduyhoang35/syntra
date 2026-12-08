# Upgrade, rollback and uninstall

Syntra treats its configuration like a dependency: each `setup` and `update` is one transaction with a
journal and a backup of every file it changes, under `.syntra/` in the project.

## Upgrade the package

```bash
npm install -g create-syntra@preview     # or @beta; from a tarball: npm install -g ./create-syntra-<version>.tgz --ignore-scripts
syntra --version                         # prints the version and its channel
```

Then, in each project:

```bash
syntra diff                              # what the new catalog would change (writes nothing)
syntra update --yes                      # applies it, with the adapters and profile recorded at install
syntra doctor                            # Healthy: … managed file(s)
```

Files you edited are kept. When the new version of such a file differs, it is written next to yours as
`<file>.syntra.new` for you to merge; `doctor` lists the file as `MODIFIED` until you do.

Verified: installing 2.1.1, then `update` with 2.2.0-preview.1, then `rollback` (back to 2.1.1,
healthy), then `uninstall` (project identical to before the first setup), from the packed tarballs
(`scripts/verify-package.cjs --previous`). For 2.2.0-preview.2: setup with the published
2.2.0-preview.1, `update` (it lists the 7 changes and applies them only with `--yes`), `doctor` healthy,
`rollback` (2.2.0-preview.1's own `doctor` healthy again), `uninstall`, on macOS from the release
tarball ([release report](TECHNICAL-PREVIEW-RELEASE-REPORT.md)).

## Roll back

```bash
syntra rollback          # undoes the latest transaction (the last setup or update)
syntra rollback          # again: the one before
```

Rollback refuses when a file it would restore was changed after that transaction, so it never discards
your work silently. `--force` restores anyway. A pending (interrupted) transaction is rolled back
first; `doctor` and `diagnose` tell you when one exists.

To go back to the previous **package** version as well, install it again
(`npm install -g create-syntra@<old version>`) after rolling back the projects.

## Uninstall

```bash
syntra uninstall         # undoes every transaction, newest first
```

The project is back to its state before the first setup, byte for byte: files Syntra created are
removed, files it changed (for example your `AGENTS.md` or `.claude/settings.json`) are restored from
the backups. `.syntra/` is kept: it holds the backups and journals, and any work data (gate runs,
specs, memory). Delete it yourself when you no longer need it. Then remove the package:

```bash
npm uninstall -g create-syntra
```

## When something goes wrong

| Symptom | What to do |
|---|---|
| `doctor` reports `PENDING_TRANSACTION` | An install was interrupted: `syntra rollback` |
| `rollback` says a file was modified after the transaction | Keep your edit and leave the install as it is, or `--force` to discard the edit |
| `INVALID_JSON` in `.claude/settings.json` | Fix the syntax (the host cannot read it either); `doctor` again |
| A transaction journal is reported invalid | Restore it from git; Syntra never acts on a journal it did not write |

More in [Troubleshooting](../getting-started/TROUBLESHOOTING.md).
