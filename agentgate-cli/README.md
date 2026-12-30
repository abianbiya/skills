# AgentGate (`@abianbiya/agentgate`)

Cross-harness adversarial code and speclet review CLI.

Separates **code authorship** from **code auditing** by dispatching fresh, zero-context reviewers across distinct model families (`claude`, `codex`, `pi`, `openai`, `ollama`, or any OpenAI-compatible HTTP endpoint), clustering corroborated cross-model findings, and returning deterministic ship/warn/block exit codes.

## Install

```bash
npm install -g @abianbiya/agentgate
agentgate drivers
```

Requires Node.js 20+, git, and at least one reviewer: the `claude`, `codex` or `pi` CLI, Ollama, or an OpenAI-compatible API.

Reviews send your diff to the reviewers you choose, which are usually external services. Common secret patterns are redacted; personal data is not. Check the diff before you run it.

## Quick Start

```bash
# Review the latest commit with Claude + Codex across correctness & security
agentgate review HEAD~1..HEAD \
  --repo /path/to/repo \
  --reviewers claude,codex \
  --lenses correctness,security

# Output a PR-ready Markdown report
agentgate review origin/main..HEAD --format md

# Agent-native workflow (exclude author's own model family, include untracked files, JSON output)
agentgate review working --exclude-self claude --reviewers claude,codex --format json

# Install opt-in pre-push git hook + .agentgate.json in any repo
agentgate init --reviewers claude,codex --lenses correctness,security --mode split
# Bypass once when needed:
SKIP_AGENTGATE=1 git push

# Direct HTTP API / Ollama example
OPENAI_API_KEY=... agentgate review staged \
  --reviewers openai:gpt-4o-mini,ollama:qwen2.5-coder:7b
```

## Exit Codes

- `0` — `SHIP` (or `WARN` without `--strict`)
- `2` — `BLOCK` (or `WARN` with `--strict`)
- `3` — `ERROR` / `INCOMPLETE`

## Research & Audit Ledger (`agentgate.run.v2`)

Every run writes a structured JSON ledger to `<repo>/.agentgate/runs/<timestamp>-<sha>-<diffhash>.json` (disable with `--no-ledger` or redirect with `--out <dir>`), capturing diff hash, redacted secret count, deduplicated clusters, cross-reviewer corroboration rate, per-reviewer timings, validated findings, and rejected prose.

## Tests

```bash
npm test
```
