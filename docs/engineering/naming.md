# Naming Convention

## General

- A name says **what** something is or does in the domain, not **how** it is implemented.
- Length follows scope: a loop index may be `index`; an exported function needs a full phrase.
- One word per concept across the code base. Syntra uses *gate*, *finding*, *evidence*, *catalog entry*,
  *profile*, *adapter*, *host*; do not introduce synonyms (*check* for gate, *issue* for finding).

## Files and directories

| Kind | Convention | Example |
|---|---|---|
| Source file | kebab-case, named for its responsibility | `maintainability-gate.ts`, `cli-runner.ts` |
| Module directory | kebab-case noun for the concern | `src/core/project-intelligence/` |
| Test file | the subject's name + `.test.ts` | `maintainability-gate.test.ts` |
| Catalog entry | `<kind>.<id>.yaml` + `.md` body | `rule.engineering-integrity.yaml` |

Generic names are findings (`generic-name`): `utils`, `util`, `helpers`, `helper`, `misc`, `common`, `shared`,
`temp`, `tmp`, `stuff`, `manager`, `managers`. A documented module may keep one as an **exemption with a reason**
(this repository exempts `src/shared`, `src/adapters/common`, `tests/helpers`, `tests/unit/shared`).

## Functions and methods

- A verb phrase: `analyzeProject`, `acceptBaseline`, `describeFindings`.
- Queries return without changing state (`findingKey`); commands change state and say so (`writeManifest`).
- Booleans and predicates read as questions: `isMaintainabilityGate`, `hasReason`.
- Generic function names are findings: `process`, `handle`, `helper`, `manager`, `data`, `result`, `response`,
  `item`, `value`, `obj`, `temp`, `tmp`, `stuff`, `doStuff`, `foo`, `bar`.

## Types, constants and variables

- Types and classes: PascalCase nouns (`MaintainabilityConfig`, `GateRunner`).
- Module-level constants: UPPER_SNAKE_CASE (`DEFAULT_THRESHOLDS`, `MAINTAINABILITY_GATE_ID`).
- Variables: camelCase nouns. A variable holding a list is plural (`findings`), a map says its key (`entriesById`).
- Units go in the name when not in the type: `timeoutMs`, `maxBytes`.

## Tests

`describe` names the subject; `it` states behaviour as `should … when …`. A test name that needs the body
to be understood is renamed.

## Enforcement

`generic-name` in `gate.maintainability` checks file and directory names and function names. Variable names,
vocabulary consistency and test names are review questions ([review checklist](review-checklist.md)).
