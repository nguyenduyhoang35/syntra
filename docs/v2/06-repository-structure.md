# 06 — Repository Structure

| Field | Value |
|---|---|
| Status | Implemented; this document records the structure and its dependency rules. |
| Date | 2026-11-23, structure updated 2026-12-08 |
| Related | [05 Architecture §4](05-architecture-specification.md#4-layered-architecture-modular-monolith) · [08 Roadmap](08-implementation-roadmap.md) |

## 1. Purpose and scope

This document defines the directory structure, the responsibilities of each module and the
dependency rules.

## 2. Structure

The source is TypeScript compiled to `dist/` (ADR-011). The tree below lists every directory under
`src/` and `src/core/`; `tests/architecture/maintainability.test.ts` fails when one is missing here.

```
syntra/
├── bin/
│   └── cli.js                      # thin launcher → dist/cli
├── src/
│   ├── cli/                        # argument parsing, prompts, output, exit codes, one file per command group
│   ├── app/                        # use cases: create, setup, diff, update, rollback, doctor, plan, explain,
│   │                               #   verify, report, runs, packs, foundation, maintainability, …
│   ├── core/
│   │   ├── contracts/              # shared value types: ProjectProfile, Plan, GateResult, …
│   │   ├── context/                # profile selection and always-loaded context measurement
│   │   ├── context-intel/          # context assembler: what goes to the planner or agent within a budget
│   │   ├── contract/               # interface contract compatibility between versions
│   │   ├── design/                 # design knowledge, tokens, critique and design gates' rules
│   │   ├── evaluation/             # routing, sensitivity and regression evaluation; usage-cost estimation
│   │   ├── execution/              # plan steps and their state machine
│   │   ├── findings/               # SARIF findings: parse, fingerprint, baseline ratchet (gate.findings)
│   │   ├── foundation/             # engineering foundation registry, checks, licenses, project facts
│   │   ├── isolation/              # isolation profiles and the controls each must enforce (policy only)
│   │   ├── maintainability/        # source measurement and the accepted-findings ratchet (gate.maintainability)
│   │   ├── memory/                 # project memory rules: approved decisions, conventions, anti-patterns
│   │   ├── orchestration/          # execution phases and the step graph
│   │   ├── planning/               # task classification into capabilities
│   │   ├── policy/                 # permission policy engine and command matching
│   │   ├── project-detection/      # stack and workspace detection
│   │   ├── project-intelligence/   # file model, import graph, ownership and change impact
│   │   ├── routing/                # router, sensitivity and impact merge
│   │   ├── spec/                   # living spec: parse, analyze, change, trace, lock
│   │   └── team/                   # team roles and delivery modes mapped onto workflows and gates
│   ├── registry/                   # catalog loading, schema and semantic validation, packs, knowledge
│   ├── adapters/
│   │   ├── adapter.ts              # Adapter interface (05 §10.1)
│   │   ├── claude-code/
│   │   ├── codex/
│   │   ├── common/                 # code both adapters share: host matrix, delivery, instructions
│   │   └── hook-runtime/           # self-contained PreToolUse hook copied into projects
│   ├── installer/                  # op planning, ownership classes, diff, backup, apply, manifest
│   ├── isolation/                  # isolation providers (seatbelt, bubblewrap) and the process tree
│   ├── quality/                    # gate runner, built-in gates, evidence capture, reports
│   ├── shared/                     # fs abstraction, hashing, glob, paths, errors, platform utils
│   └── types/                      # declarations for untyped dependencies
├── catalog/                        # SINGLE source of truth for content (shipped)
│   ├── schemas/                    # JSON Schemas (envelope + per kind + io + manifest)
│   ├── domains/                    # 12 files: product-business.yaml … integration-automation.yaml
│   ├── capabilities/
│   ├── agents/                     # canonical agents (05 §6.6) + stack agents
│   ├── skills/                     # <id>.yaml + <id>.md (+ resources/)
│   ├── rules/
│   ├── workflows/
│   ├── tools/
│   ├── profiles/                   # starter, standard, strict
│   └── policies/                   # mandatory safety (read-only) + default project policy
├── foundations/                    # engineering standards, reusable implementations, template pages
├── templates/                      # application templates ONLY (no AI config copies)
├── benchmarks/
│   ├── eval/                       # routing and sensitivity evaluation sets with their baseline
│   └── suite/                      # benchmark tasks, fixtures, hidden tests and solutions
├── tests/                          # unit, contract, golden, installer, security, architecture, e2e, …
├── docs/
│   ├── v2/                         # this document set
│   ├── engineering/                # engineering integrity standards and the technical debt register
│   ├── guides/                     # user guides
│   └── audits/, releases/, security/, specs/, getting-started/
├── scripts/                        # dev-only scripts (catalog validation, doc generation)
├── .syntra/maintainability.json    # this repository's own gate.maintainability settings and accepted findings
└── .github/workflows/              # CI (09 §3.3)
```

## 3. Module responsibilities and dependency rules

| Module | Owns | May depend on | Must not depend on |
|---|---|---|---|
| `cli` | Flags, prompts, rendering, exit codes | `app`, a `core` module through its index | `adapters`, `installer`, `isolation` |
| `app` | Use-case orchestration, transactions | `core`, `registry`, `installer`, `adapters` (via the interface), `quality`, `isolation` | — |
| `core/*` | Provider-independent logic | `core/contracts`, `registry`, `shared` | `adapters`, `installer`, `cli`, `app`, `isolation`, host formats |
| `registry` | Catalog loading, validation, query | `shared` | `core` logic, `adapters`, `installer`, `cli`, `app`, `quality` |
| `adapters/<host>` | Host-native generation, permission mapping, detection | `core`, `registry`, `shared`, `adapters/common` | other host adapters, `installer`, `cli`, `app` |
| `installer` | File-operation application, manifest, backup, rollback | `shared` | `adapters`, `core`, `cli`, `app` |
| `quality` | Gate execution and evidence | `core`, `registry`, `shared` | `adapters`, `installer`, `cli`, `app` |
| `isolation` | Isolation providers that enforce a policy | `core/isolation`, `shared` | `adapters`, `installer`, `cli`, `app`, `quality`, `registry` |
| `shared` | Primitives every layer may use | — | every other module |

Checked by `tests/architecture/dependency-rules.test.ts`. Imports that still break a rule are listed there
as debt (TD-05 in [the technical debt register](../engineering/tech-debt-register.md)); the list may only
shrink. The same file checks that there is no runtime import cycle between source files.

## 4. Package contents (`package.json#files`)

`bin/`, `dist/` (compiled `src/`), `catalog/`, `templates/`, `README.md`, `LICENSE`. `benchmarks/`
and `tests/` are not shipped. Publishing remains manual and requires approval (safety.publish-approval).

## 5. Acceptance criteria

- [x] The target tree covers every module in EXECUTION-SPECIFICATION §12, plus `app/`, `catalog/policies` and `catalog/profiles`.
- [x] Dependency rules are stated in a form a CI test can check.
- [x] Clearly marked as a target, not executed.
