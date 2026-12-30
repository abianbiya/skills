# AI Agent Skills

A curated collection of skills I've built and refined for Claude Code and AI coding agents. Each skill extends an agent's capabilities with specialized workflows, domain knowledge, and structured processes.

## What are skills?

Skills are instruction sets that activate when you invoke a slash command in Claude Code (e.g. `/specflow`). They give the agent a complete, opinionated workflow for a specific domain — so you don't have to re-explain the process every time.

## Available Skills

### [specflow](./specflow/)

Spec-driven development orchestrator. Transforms a rough feature idea into structured requirements, a technical design, an implementation task list, and guides execution task-by-task with validation at each step.

**Workflow:** Requirements → Design → Tasks → Execution → Lifecycle management

**Best for:** Any feature where you want to think before you code — especially mid-to-large features where scope creep and missed requirements are real risks.

---

### [laralag](./laralag/)

Expert guide for the [Laralag](https://github.com/abianbiya/laralag) Laravel package — a CRUD generator and access management system. Gives an AI agent full awareness of the package conventions so it can generate modules, configure RBAC, manage menus, and work with the built-in settings system without constant hand-holding.

**Covers:** `lag:module` / `lag:api` / `lag:migration` generators · RBAC (roles, permissions, scopes, session caching) · menu hierarchy · Config/ConfigGroup settings module · `setting()` helper · debugging permissions

**Best for:** Any Laravel project using the Laralag package.

---

### [speclet](./speclet/)

Lightweight spec-driven development for small features — one spec file (`.speclet/{feature}.md`) capturing requirements, EARS-lite acceptance criteria, design notes, and a coding checklist, with a single approval gate before any code is written.

**Workflow:** Draft → Approval → Execute and validate in dependency order → Report. You can mark the speclet done or archive it later.

**Best for:** Small features where a full SpecFlow workflow would be excessive — and for any time you want a prepared, approved todo list before the agent starts building.

**Also available as a pi package** — bundles the skill with a live checklist panel, `/speclet` picker, details popup, and task inspector:

```bash
pi install npm:@abianbiya/speclet
```

---

### [agentgate](./agentgate/)

Cross-model review gate for coding agents. Before an agent calls its work done, a different model family (Claude, Codex, Pi, Ollama or OpenAI) reviews the diff for correctness and security bugs and returns a `SHIP`, `WARN` or `BLOCK` verdict.

**Workflow:** Check what will be sent → Review → Fix and recheck (2 rounds at most) → Report the verdict

**Best for:** Non-trivial changes, especially auth, payments, database queries, migrations and concurrency.

**Requires the AgentGate CLI** and at least one reviewer it can call. Reviews send your diff to that reviewer, which is usually an external service:

```bash
npm install -g @abianbiya/agentgate
```

---

## Coming Soon

| Skill | Description |
|-------|-------------|
| `myunnes-base` | Conventions, patterns, and domain knowledge for the UNNES base system |

---

## Installation

Uses [`npx skills`](https://github.com/vercel-labs/skills) — a universal CLI for installing agent skills from any GitHub repo.

**Install all skills:**
```bash
npx skills add abianbiya/skills
```

**Install a specific skill:**
```bash
npx skills add abianbiya/skills -s specflow
```

**Install globally** (available across all projects):
```bash
npx skills add abianbiya/skills -s specflow -g
```

### Update

Re-run the same command to pull the latest version.

### Manual install (fallback)

```bash
npx degit abianbiya/skills/specflow ~/.claude/skills/specflow
```

---

## How to Use

Once installed, invoke the skill with its slash command in Claude Code:

```
/specflow <your feature idea>
```

Each skill contains a `SKILL.md` (the core instructions) and a `references/` directory with detailed phase guidance.

---

## Author

Built by [Abi Anbiya](https://github.com/abianbiya) — Software Developer at Universitas Negeri Semarang, exploring AI-assisted software development.
