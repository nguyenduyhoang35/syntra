# Engineering foundation (experimental)

Standards your code follows, verified code you can reuse, and the roles and stages that use them.
The design and the benchmark are in [docs/v2/20](../v2/20-engineering-foundation.md).

## Find what fits a task

```bash
npx create-syntra foundation facts
npx create-syntra foundation select --task "add role-based access control to the orders API"
```

- `facts` shows what the toolkit read from your manifests: languages, frameworks with versions, and
  architecture signals.
- `select` lists implementations you can reuse, standards to follow, and entries that cannot be used,
  each with its reason.

An implementation is recommended only when:

- its stack matches your project;
- its license is allowed;
- its tests passed on its current source.

Other commands:

- `foundation list [--kind standard|implementation|template]` lists the registry.
- `foundation search <words>` searches it.
- `foundation show <id>` gives an entry's license, provenance, dependencies and evidence.
- `foundation verify --kind template` creates a project from each template, installs its dependencies
  from the npm registry and runs its check (typecheck, and build where there is one).

## Review status

`foundation list` and `foundation show` give every entry one review status, derived from its record
so it cannot drift from it:

| Status | When |
|---|---|
| Unreviewed | No named person has reviewed its security. Includes entries whose tests pass: a passing build is not a review |
| Reviewed | `security: reviewed` with `reviewedBy`, `reviewedAt` and notes; tests not recorded as verified |
| Verified | Reviewed, and `quality: verified` with a PASS recorded for its current files |
| Deprecated | `lifecycle: deprecated`, whatever else is recorded |

In 2.2.0-preview.1 every entry is **Unreviewed**.

Licenses are SPDX expressions: for `A OR B` the less restrictive side counts (you may choose it), for
`A AND B` the more restrictive (both apply); a linking exception (`WITH`) turns strong copyleft into a
case for a person to decide. Search and selection match words, not meaning: there is no semantic or
embedding search.

## Follow standards

```bash
npx create-syntra foundation adopt std.security std.testing
npx create-syntra foundation check
```

- `adopt` records the standards in `.syntra/foundations.lock.json`.
- `check` runs their machine checks: layer boundaries, forbidden patterns and required files. Checks
  marked `manual` are listed for review.

## Reuse code

```bash
npx create-syntra foundation apply impl.backend.ts.rbac --dry-run
npx create-syntra foundation apply impl.backend.ts.rbac --to src/shared/rbac
npx create-syntra foundation status
```

`apply`:

- copies the files;
- adopts the standards the implementation depends on;
- records each file's digest;
- refuses to overwrite a file you changed, unless you pass `--force`.

`status` shows:

- applied files you edited since;
- newer versions in the registry;
- deprecations.

`rollback` undoes an apply.

## Gate it

Add the gates to a profile, or run them directly:

```bash
npx create-syntra gates run --gate gate.foundation-standards --gate gate.foundation-provenance --gate gate.license-compliance
```

| Gate | Checks |
|---|---|
| `gate.foundation-standards` | Adopted standards' checks |
| `gate.foundation-provenance` | Applied code is in the registry, with an allowed license and passing tests on the version you applied |
| `gate.license-compliance` | Licenses of shipped dependencies, read from the npm lockfile, a CycloneDX SBOM (`bom.json`) or the project's `.venv` |
| `gate.maintainability` | No new or worse maintainability finding (function length, complexity, nesting, parameters, file length, `any`, empty `catch`, unexplained suppressions, untracked TODOs, generic names, import cycles, duplicated functions, weakened tests, unused exports) against `.syntra/maintainability.json`, and baseline growth against a base revision; see [quality gates](../engineering/quality-gates.md) |

For Maven, Gradle, Go or Cargo, generate a CycloneDX JSON SBOM in the build (for Maven:
`mvn org.cyclonedx:cyclonedx-maven-plugin:makeAggregateBom`), then run the gate. The gate does not run
build tools itself.

A gate that cannot decide reports NOT_VERIFIED, with the reason. It never reports PASS in that case.

## Plan with roles

```bash
npx create-syntra team list
npx create-syntra team show backend-engineer
npx create-syntra team modes
npx create-syntra team plan --mode feature --task "add RBAC authorization to the orders REST API"
```

A plan lists:

- the mode's stages;
- who does each stage;
- the catalog workflow, commands and gates of each stage;
- the exit condition of each stage;
- the roles the task added, and why;
- the standards and reusable code for each role.

Roles are briefings for the catalog agents; no new agent is installed.

## Give an agent its foundation

```bash
npx create-syntra context pack --task "add RBAC to the orders API" --role backend-engineer
```

The pack's `foundation` section holds what that role should reuse and follow. Without `--role`, it
holds everything the selection recommends.

## Limits

Everything here is a preview:

- No entry is security-reviewed. `foundation validate` refuses `security: reviewed` without
  `reviewedBy`, `reviewedAt` and `notes` (the evidence), and `known-issues` without notes.
- `foundation validate` also refuses an implementation or template that claims `quality: verified`
  without a PASS recorded for its current files (missing, failed or stale evidence).
- A template's check covers dependency install (with `--ignore-scripts`), typecheck and build. It runs
  no tests, lint, dependency audit, app or native mobile build, and no install scripts: a template
  PASS says nothing about those, which stay NOT_VERIFIED.
- Code is offered only when your task names its topic, and the reasons list the matching words.
  Matching is by words, so a task written in other words can miss reusable code: search with
  `foundation search` as well.
