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

## Standalone Pi Extensions

### [Lean Memory](./lean-memory-pi/)

Project-isolated memory with an explicit global layer, per-worktree facts/tasks/logs, scoped keyword search, and stable context snapshots. Reuses and credits the scratchpad/deletion helpers from **[pi-memory by Jay Zeng](https://github.com/jayzeng/pi-memory)**, preserving the upstream MIT license. Unrelated projects and legacy mixed archives are excluded from injection and search.

This is a separate Pi package (`pi install npm:@abianbiya/lean-memory`), not a skill and not automatically loaded by the collection's root manifest. See its [installation and duplicate-loading instructions](./lean-memory-pi/README.md).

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
