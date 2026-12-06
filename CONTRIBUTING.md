# Contributing to Syntra

Thanks for helping. Syntra turns one versioned catalog into native configuration for Claude Code and
Codex, so most contributions are either catalog content (rules, skills, agents, workflows) or code in
`src/` (adapters, installer, gates, CLI).

The CLI and npm package are still named `create-ai-agent-setup`, and installs write
`.ai-agent-setup/`. Keep those names in code and tests until a rename is decided.

## Set up

Node.js 20 or later.

```bash
git clone https://github.com/<your-account>/syntra.git   # your fork
cd syntra
npm ci
npm run build
```

Try your change on a scratch project:

```bash
node bin/cli.js diff ../scratch-project
node bin/cli.js setup ../scratch-project --yes
node bin/cli.js rollback ../scratch-project
```

## Where things live

| Path | What it holds |
|---|---|
| `catalog/` | Rules, skills, agents, workflows, policies, profiles and tools: YAML entries with Markdown bodies, checked against `catalog/schemas/` |
| `src/` | The CLI, the registry, the host adapters, the installer, the quality and regression gates |
| `foundations/` | Engineering standards, reusable implementations with their evidence, and template pages |
| `templates/` | The project templates used by `create` |
| `tests/` | Unit, contract, golden, installer, security and end-to-end tests |
| `docs/guides/` | User guides; `docs/v2/` holds the design documents and decisions |

## Make a change

1. Branch from `main`: `feature/<short-name>` or `fix/<short-name>`.
2. Write a failing test first, then the change.
3. Catalog content: run `npm run catalog:validate`. It also prints the always-loaded context per
   profile; keep it within budget.
4. The golden snapshots in `tests/golden/` show exactly what each host receives. If your change alters
   them on purpose, review the diff and update them with `npx vitest run tests/golden -u`. Do not
   update a snapshot just to make a test pass.
5. If the catalog counts change, run `npm run docs:summary` to refresh the table in both READMEs.
6. Add a line to `CHANGELOG.md` under `## [Unreleased]` for anything a user would notice.

Before you open a pull request:

```bash
npm run typecheck
npm run lint              # zero warnings
npm test
npm run test:coverage     # fails below 80% on any metric
```

CI runs the same tests on Linux and Windows with Node 20, 22 and 24, and on macOS with Node 20 and
24. A separate workflow creates and builds the templates when their files change.

## Commits and pull requests

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(catalog): add a Rust error-handling rule
fix(installer): keep CRLF files byte for byte on rollback
docs(guides): explain pack approval
```

`main` accepts changes only through pull requests. Fill in the pull request template, link the issue it
closes, and say how you tested it.

## Security

Do not post the details of a vulnerability in a public issue. Open an issue asking the maintainer for a
private contact, without the details.

## Questions

Open an issue with the `question` label.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
