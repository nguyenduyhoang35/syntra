# Branch protection for `main`: current state and proposal (2026-12-07)

This is a proposal for the repository owner. Nothing here has been applied; repository settings were
only read through the GitHub API.

## 1. Current state

Read on 2026-12-07 from `repos/nguyenduyhoang35/syntra/rulesets/28852064` and related endpoints.

| Setting | Current value | Assessment |
|---|---|---|
| Ruleset `bao-ve-main` | active, target the default branch | OK |
| Bypass actors | none (admins included) | OK |
| Branch deletion | blocked (`deletion`) | OK |
| Force push | blocked (`non_fast_forward`) | OK |
| Branch creation | blocked (`creation`), so `main` cannot be re-created after a deletion | OK |
| Pull request required | yes | OK |
| Required approvals | **0** | Gap: a pull request can be merged by its own author |
| Code owner review | not required; no CODEOWNERS file | Gap (needs named owners first) |
| Dismiss stale approvals on push | no | Gap once approvals are required |
| Approval of the last push | not required | Gap once approvals are required |
| Unattributed changes need extra approval | yes | OK |
| Conversation resolution | not required | Optional |
| Required status checks | rule present with an **empty list** | Gap: a pull request can be merged while CI fails |
| Strict status checks (up to date with `main`) | no | Gap once checks are required |
| Allowed merge methods | merge, squash, rebase | Optional to narrow |
| Classic branch protection | none (`404 Branch not protected`) | OK: the ruleset is the single source |
| Collaborators | 1 (`nguyenduyhoang35`, admin) | Constraint, see §3 |
| Actions: default token permissions | `read`; Actions cannot approve pull requests | OK |
| Actions: allowed actions | all; SHA pinning not required | Optional: workflows already pin by commit |
| Private vulnerability reporting | disabled | Gap ([SECURITY.md](../../SECURITY.md) says so) |
| Secret scanning, push protection | enabled | OK |
| Dependabot security updates | disabled | Optional |

## 2. Proposed ruleset

Keep `bao-ve-main` and change two rules.

**Required status checks.** Require the eight jobs of the `CI` workflow, by their exact names, from
GitHub Actions, and require the branch to be up to date with `main`:

```
test (ubuntu-latest, node 20)
test (ubuntu-latest, node 22)
test (ubuntu-latest, node 24)
test (macos-latest, node 20)
test (macos-latest, node 24)
test (windows-latest, node 20)
test (windows-latest, node 22)
test (windows-latest, node 24)
```

Do **not** require the `template (…)` jobs: the `Templates` workflow runs only when template files
change, and a required check that never runs blocks the merge forever. If the CI matrix changes, the
list must change with it in the same pull request, or merges stop.

**Pull request.** At least one approval from someone other than the author, with stale approvals
dismissed on push and the last push approved. When a CODEOWNERS file names real owners, also require
code owner review.

The same change as a request the owner can run (it replaces the ruleset's rules; GitHub Actions is
integration 15368):

```bash
gh api -X PUT repos/nguyenduyhoang35/syntra/rulesets/28852064 --input - <<'JSON'
{
  "name": "bao-ve-main",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [],
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "creation" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_last_push_approval": true,
        "require_code_owner_review": false,
        "required_review_thread_resolution": false,
        "allowed_merge_methods": ["merge", "squash", "rebase"] } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": true,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "test (ubuntu-latest, node 20)", "integration_id": 15368 },
          { "context": "test (ubuntu-latest, node 22)", "integration_id": 15368 },
          { "context": "test (ubuntu-latest, node 24)", "integration_id": 15368 },
          { "context": "test (macos-latest, node 20)", "integration_id": 15368 },
          { "context": "test (macos-latest, node 24)", "integration_id": 15368 },
          { "context": "test (windows-latest, node 20)", "integration_id": 15368 },
          { "context": "test (windows-latest, node 22)", "integration_id": 15368 },
          { "context": "test (windows-latest, node 24)", "integration_id": 15368 } ] } }
  ]
}
JSON
```

## 3. The one-maintainer constraint

GitHub does not let the author approve their own pull request. With one collaborator,
`required_approving_review_count: 1` stops every merge, including the owner's. Choose one:

1. **Add a second reviewer** with write access, then apply §2 as written. This is the only option that
   gives a review by someone other than the author.
2. **Until then, apply only the status checks** and keep `required_approving_review_count: 0`. CI then
   gates every merge, but nobody else reviews. State this in the release notes.
3. **Approvals with an owner bypass** (`bypass_actors` with the admin role, `bypass_mode:
   "pull_request"`). Not recommended: the bypass also skips the required checks, and the ruleset then
   protects against everyone except the person most likely to merge.

The release approval record (`releases/<version>.json`, see
[13 §2](../v2/13-release-checklist.md#2-owner-approval-for-each-release)) is only as strong as this
review: with option 2 or 3, one person can write and merge every approval.

## 4. Owner steps

1. Decide between §3 options 1 and 2.
2. Apply the ruleset (GitHub, Settings › Rules › Rulesets › `bao-ve-main`, or the request in §2 with
   the approval count chosen).
3. Open a pull request and check that the eight `test (…)` checks are listed as required and that the
   merge button stays disabled until they pass.
4. Optionally: enable private vulnerability reporting (Settings › Security), then update
   [SECURITY.md](../../SECURITY.md); add CODEOWNERS with the real owners; require SHA-pinned actions.
