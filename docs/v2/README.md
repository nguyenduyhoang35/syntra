# Syntra design documents

| Field | Value |
|---|---|
| Status | Implementation in progress (2.0 merged; 2.1 and 2.2 partly implemented). Progress: [08 §8](08-implementation-roadmap.md#8-implementation-status) |
| Date | 2026-11-23 (status updated 2026-11-24) |
| Governing instruction | [EXECUTION-SPECIFICATION.md](EXECUTION-SPECIFICATION.md) |

## Reading order

| # | Document | Answers |
|---|---|---|
| 04 | [Product Specification](04-product-specification.md) | What is Syntra, for whom, and with which requirements? (`FR-xx`, `NFR-xx`) |
| 05 | [Architecture Specification](05-architecture-specification.md) | Core, catalog contracts, hybrid routing, context, policy, adapters, installer, quality |
| 06 | [Repository Structure](06-repository-structure.md) | Target layout and where each current path goes |
| 08 | [Implementation Roadmap](08-implementation-roadmap.md) | 2.0, 2.1 and 2.2 work items, dependencies and exit criteria (`W*`) |
| 09 | [Testing & Benchmark Strategy](09-testing-and-benchmark-strategy.md) | How the toolkit is tested and how Syntra is compared with no configuration |
| 10 | [Architecture Decisions](10-architecture-decisions.md) | Accepted and proposed ADRs, conflicts, open questions |
| 11 | [Runtime Threat Model](11-runtime-threat-model.md) | What protects approvals, events and evidence, and what does not |
| 12 | [Runtime Isolation security report](12-runtime-isolation-security-report.md) | W2.2-09 security tests 1–12 on a real kernel sandbox: PASS / FAIL / NOT_VERIFIED |
| 13 | [Release checklist](13-release-checklist.md) | W2.2-08 automated release gates (`npm run release:check`), owner approval for each release (`releases/<version>.json`) and the sign-off of earlier releases |
| 15 | [Review of the evaluation set and the benchmark](15-eval-benchmark-review.md) | Independent first review, what was fixed, and the checklist for the human second reviewer (S8) |
| 16 | [Language packs and polyglot gates](16-language-packs.md) | Rules, build skills and gate commands for every common stack |
| 17 | [Regression gates](17-regression-gates.md) | No test that passed may break, a fix needs a test that fails without it, coverage must not drop |
| 18 | [Spec intelligence](18-spec-intelligence.md) | Requirement analysis, plan waves and roles, greenfield/brownfield/change workflows, per-task context, spec gates, agent adapters, benchmark |
| 19 | [Context intelligence](19-context-intelligence.md) | Impact with tests, context packs within a budget, large output kept out of the conversation, session state, benchmark |
| 20 | [Engineering foundation](20-engineering-foundation.md) | Base Code standards, verified Base Source Code with license and provenance, selection, gates, team roles, delivery modes, benchmark |

## Conventions

- **Status labels:** `EXISTING`, `PARTIAL`, `MISSING`, `PLANNED`, `UNVERIFIED`.
  Everything in 04–10 is `PLANNED` unless it is marked otherwise.
- **Terminology:** canonical definitions are in [05 §2](05-architecture-specification.md#2-terminology-canonical).
- **Domain IDs:** D01–D12, defined in [05 §6.7](05-architecture-specification.md#67-initial-domain-catalog-v20-foundation).
- **Host facts** (Claude Code, Codex) were verified against official docs on 2026-11-23 and must be
  re-verified before implementation ([09 §3.4](09-testing-and-benchmark-strategy.md#34-host-compatibility-checks)).
- **Targets and percentages** in these documents are hypotheses unless a benchmark report is cited.
  None has been measured yet.
