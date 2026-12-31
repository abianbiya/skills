---
name: agentgate
description: Cross-harness adversarial code and speclet review gate for AI coding agents. Use before declaring non-trivial code changes done, before pushing, or whenever you want an independent model family (Claude, Codex, Pi, Ollama, OpenAI) to audit your working diff or commits for correctness, security, and backward-compatibility bugs.
---

# AgentGate — Cross-Model Review Gate for Coding Agents

Never grade your own homework. Before finishing non-trivial code changes—especially auth, payments, DB queries, migrations, concurrency, or multi-file refactors—invoke `agentgate` so an **independent model family** reviews your diff with zero shared context.

## When to Invoke
- After completing implementation and local tests, before handing work back or pushing.
- Whenever a `.speclet` / spec file defines acceptance criteria that must be verified against the diff.
- Skip only for trivial one-line typo/comment edits.

## Requirements
The `agentgate` CLI must be installed (Node.js 20+). If `agentgate drivers` fails because the command is missing, ask the user before installing it: `npm install -g @abianbiya/agentgate`. At least one reviewer outside your own model family must show `OK`.

## Check Scope First
Reviewers are usually external services, and redaction only catches common secret patterns, not personal or customer data. Before **every** review, including re-runs, read exactly what will be sent, removed lines included:
- `working`: `git diff HEAD`, plus every file listed by `git ls-files --others --exclude-standard`
- `staged`: `git diff --cached`
- `<base>..HEAD`: `git diff <base>..HEAD` and the commit subjects in `git log --oneline <base>..HEAD`
- the `--spec` file, if used

If any of it is sensitive, do not send it: stop and ask the user. If it includes unrelated changes:
- Uncommitted: stage only the task files and use `staged`. If the index already holds unrelated changes, ask the user first.
- Committed: staging cannot separate them. Review each task-only commit range on its own (`<commit>~1..<commit>` for a single commit), and all of them must pass. If a commit mixes task and unrelated work, ask the user.

## Standard Agent Command
Always exclude your own harness family with `--exclude-self` so another model family performs the audit:

```bash
# If you are Claude Code:
agentgate review working --exclude-self claude --reviewers claude,codex --lenses correctness,security --mode paired --format json

# If you are Codex:
agentgate review working --exclude-self codex --reviewers claude,codex --lenses correctness,security --mode paired --format json

# If you are Pi (choose independent CLI reviewers, e.g. claude + codex):
agentgate review working --exclude-self pi --reviewers claude,codex --lenses correctness,security --mode split --format json
```

Add `--spec <path>` whenever a `.speclet` or contract document exists for the task.
Choose the range that covers the whole task:
- `working`: staged, unstaged, and untracked changes together.
- `staged`: only when every intended change is staged; it omits unstaged and untracked work.
- `<base>..HEAD`: committed work, where `<base>` is the commit before the task's first commit. `HEAD~1..HEAD` covers only the last commit.
- Task partly committed: run two reviews, `<base>..HEAD` plus `working` or `staged` for the rest. Both must pass.

## Autonomous Fix Loop
1. Confirm the review is complete, whatever the exit code: `counts.failed_runs` must be `0` and `diff_truncated` must be `false`. Otherwise it is not a pass: fix the failed reviewer (see exit code `3`), or for a truncated diff raise `--max-diff` or review smaller ranges, then re-run.
2. Inspect the JSON output (`verdict`, `exit_code`, `clusters[]`) and check `exit_code`:
   - `0` (`SHIP` or `WARN`): Passed if the review is complete. Address any obviously valid high-confidence `WARN` items if quick. After any such fix, re-run local tests and `agentgate review` on every affected range; this counts toward the round cap below. If the cap is reached, leave remaining `WARN` items unfixed and list them. Summarize the verdict for the final code in your report, and say so if any later change was not reviewed.
   - `2` (`BLOCK`, or `WARN` in strict mode): Inspect every `BLOCK` cluster, and every `WARN` cluster when `strict` is `true` (`file:line`, `claim`, `evidence`, `failure_scenario`, `fix_hint`). Verify against the real code, fix confirmed defects, re-run local tests, and re-run `agentgate review`.
   - `3` (`ERROR` / `INCOMPLETE`): If there is JSON, check `runs[].error` (e.g., unavailable driver or timeout) and retry once with an available independent driver from `agentgate drivers`. If there is only a plain `[agentgate] Error: ...` message (e.g., empty diff, missing spec file, bad option), correct the command and re-run.
3. Re-run on a range that contains the fix: `working` for uncommitted fixes, or `staged` after re-staging them (repeat the scope check). Re-running `<base>..HEAD` with an uncommitted fix only reviews the old code again. A passing review of the fix alone does not clear a `BLOCK` (or strict-mode `WARN`) on committed code: report it as unresolved until the fix is committed and the full `<base>..HEAD` range passes. Do not commit just to clear it unless the user asked for commits.
4. **Hard cap: maximum 2 automated fix-and-recheck rounds.** If a `BLOCK` (or strict-mode `WARN`) persists after 2 rounds—or if you believe a finding is a false positive—stop looping and escalate the exact `cluster_id`, `file:line`, and your evidence to the user.

## Non-Negotiable Rules
- **Never** drop `--exclude-self` to self-approve a `BLOCK`.
- **Never** suppress, delete, or weaken tests solely to pass the gate.
- Report the final AgentGate verdict (`SHIP` / `WARN` / `BLOCK`) and ledger path honestly in your completion summary.
