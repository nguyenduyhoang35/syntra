# Workflows

Which workflow fits which job, how to start it in Claude Code and Codex, and how far each one is
verified. "Verified" here always names the test or run that shows it.

## How a workflow runs

A workflow is a written procedure that Syntra installs into the host: a slash command in Claude Code
(`/spec`), a skill in Codex (`$spec`). The agent follows it; Syntra does not drive the model. What
Syntra adds around it is checkable: the spec chain (`spec …`), the quality gates (`gates run`), and
undo (`rollback`, `uninstall`).

| Workflow | Claude Code | Codex | What it asks the agent to do |
|---|---|---|---|
| Spec | `/spec` | `$spec` | A PRD with objectives, scope and boundaries before any code |
| Plan | `/plan` | `$plan` | Small, verifiable tasks with dependencies |
| Build | `/build` | `$build` | Implement in thin slices, test first |
| Test | `/test` | `$test` | Tests as proof; reproduce bugs first |
| Fix issue | `/fix-issue` | `$fix-issue` | Trace the root cause, failing test first, sweep for the same defect, prove with regression gates |
| Debug | `/debug` | `$debug` | Find the root cause, not the symptom |
| Review | `/review` | `$review` | Five axes: correctness, readability, architecture, security, performance |
| Simplify | `/simplify` | `$simplify` | Reduce complexity without changing behaviour |
| Deploy | `/deploy` | `$deploy-workflow` | Build, test and deploy with approval (in Claude Code the `deploy` skill takes the name; [KI-04](../releases/KNOWN-ISSUES.md)) |

## The six jobs

| Job | How | Verified by | Level |
|---|---|---|---|
| **W1 New project** | `syntra create <name> -t backend -f express` (experimental; installs the Claude Code configuration, or `--adapter codex`), then `/spec` for the first feature | Templates install without scripts, typecheck and build (`foundation verify`); their tests, lint and audit are not run ([KI-07](../releases/KNOWN-ISSUES.md)) | Experimental |
| **W2 Understand an existing codebase** | `repo index`, `repo map`, `foundation facts`, `impact <file>`; ask the agent to explain | `tests/e2e/sample-workflows.test.ts` W2: correct map, facts and related tests, source unchanged | CLI verified on the sample; commands experimental |
| **W3 Requirement → implementation → evidence** | `spec specify` → `clarify` → edit → `check` → `plan` → `checkpoint` → implement (`/build`) → `spec verify` | sample-workflows W3: each criterion mapped to its named test, PASS only when that test passed | CLI verified on the sample; commands experimental |
| **W4 Bug fix with regression proof** | `/fix-issue`; `gates run --gate gate.regression-proof,gate.no-regression` | sample-workflows W4: FAIL with only the test, PASS with the fix | Supported (`gates`); verified on the sample |
| **W5 Code review** | `/review` (Claude Code) or `$review` (Codex) | Installed with every setup; no test grades a review written by a real agent | Host workflow; agent output not verified |
| **W6 Several domains** | `plan "<task>"` (experimental) proposes domains, steps and agents; or call the installed agents directly | Routing measured below | Experimental; see the matrix |

The agent's part of W2–W4 (writing the test, the fix, the spec) is played in the tests by fixed
edits. With a real agent: Claude Code 2.1.337 completed a planned run end to end (`smoke:host` PASS,
2026-12-07); Codex has no completed run recorded ([KI-06](../releases/KNOWN-ISSUES.md)).

## Domains

What is installed for each domain, and what `plan` makes of a typical task. Measured on
2026-12-07 with 2.2.0-preview.1 on the sample project; the first five rows are also asserted by
`tests/e2e/sample-workflows.test.ts` (W6).

| Domain | Installed for the agent | `plan` on a typical task | Level |
|---|---|---|---|
| Security | `security-auditor` agent, `security-review` skill, security rule | Matches the security auditor | Routing tested |
| Frontend | `frontend` agent, `react-frontend` skill | `frontend.component-engineering` | Routing tested |
| Database | Database and SQL rules (Codex skills `database`, `sql-patterns`), Prisma build skill | `backend.database-design`, workflow `wf.build` | Routing tested |
| QA | `qa`, `test-engineer` agents, `tdd` skill | `quality.e2e-testing` | Routing tested |
| Mobile | `mobile` agent, `react-native-mobile` skill | `mobile.cross-platform-development` | Routing tested |
| Backend | `backend` agent, `nodejs-backend` / `nestjs-backend` skills | `backend.api-design`, workflow `wf.build` | Routing measured |
| Full-stack | `backend` + `frontend` agents | Backend then frontend step, workflow `wf.build` | Routing measured |
| Product (PM) | `project-manager` agent | `product-business` acceptance criteria and user stories; no workflow, steps only | Routing measured |
| Business analysis | `project-manager` agent (no separate BA agent) | `product-business` requirement and process analysis; steps only | Routing measured |
| Architecture | `systems-architect` agent, `system-design` skill | `architecture-leadership.adr-management`; steps only | Routing measured |
| DevOps | `deploy` skill and workflow, monitoring rule | `devops-sre.ci-cd`; steps only | Routing measured; no DevOps agent |
| UI/UX | `ui-ux-designer` agent | `design-ux.user-journey-mapping`; steps only | Routing measured |
| Documentation | `copywriter-seo` agent | `docs-devex.api-documentation`; steps only | Routing measured; no technical-writer agent |

"Routing tested" means a test fails if `plan` stops choosing that capability. "Routing measured" means
it was run once and recorded here. Neither says anything about the quality of what an agent then
produces.

Known misses ([KI-05](../releases/KNOWN-ISSUES.md)):

- A bug report with no domain words ("Fix the bug where a percent coupon subtracts cents") gets
  `wf.fix-issue` but no steps, and the plan is marked invalid. Add `--domain backend` or name the
  changed files.
- "Review the last change … for bugs" is planned as a bug fix (`wf.fix-issue`) with review and
  security steps, not as `/review`.
- Product, BA, architecture, DevOps, UI/UX and documentation tasks get steps but no workflow.

Use the host workflows directly when `plan` does not fit.

## Gates and what PASS means

`gates run` runs the project's own tools. PASS means the tool ran and passed; `NOT_VERIFIED` means it
could not be checked (no tool, no report, no change to prove), and is never counted as a pass. The
default profile asks for build, unit tests, lint, a secret scan of uncommitted changes and 80 %
coverage; `gates list` shows
which this project can run.
