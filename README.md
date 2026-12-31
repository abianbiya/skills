# AI Agent Skills

Skills and tools that help AI coding agents plan before they build, check their work before they finish, and show what they send to the model.

Built for [Claude Code](https://code.claude.com), [Pi](https://pi.dev) and other agents that support `SKILL.md` files.

## Which one do I need?

| I want to… | Use | Type |
|---|---|---|
| Plan and build an app or a larger feature | [SpecFlow](#specflow) | Skill, Pi package |
| Plan a small feature or get a todo list to approve | [Speclet](#speclet) | Skill, Pi package |
| Have a different AI model review my changes | [AgentGate](#agentgate) | Skill + CLI |
| Find out what is filling up my context in Pi | [LLM Audit](#llm-audit) | Pi extension |

They work on their own or together. For example: plan with Speclet, let the agent build it, then have AgentGate check the diff against the spec.

## Quick start

Install a skill with [`npx skills`](https://github.com/vercel-labs/skills):

```bash
npx skills add abianbiya/skills -s speclet
```

Then ask your agent for something, or call the skill by name in Claude Code:

```text
/speclet add CSV export to the orders page
```

The agent writes a short spec and waits for your approval before it changes any code.

---

## SpecFlow

**Plan first, then build in steps you can see working.** For new apps and mid-to-large features.

1. **Discover:** the agent interviews you about goals, users and behaviour.
2. **Plan:** it writes requirements, a design and a task list for you to approve.
3. **Build:** it works through the approved tasks and shows you the result.
4. **Finish:** you mark the spec complete, archive it, or pick it up again later.

Specs are plain Markdown files in `.specflow/`, so you can read, edit and commit them.

```bash
npx skills add abianbiya/skills -s specflow    # skill
pi install npm:@abianbiya/specflow             # Pi: skill + live progress panel
```

[Skill](./specflow/SKILL.md) · [Pi package guide](./specflow-pi/README.md) · [npm](https://www.npmjs.com/package/@abianbiya/specflow)

## Speclet

**One file, one approval, then build.** For small features where SpecFlow would be too much.

Each feature gets a single file with its requirements, testable acceptance criteria, design notes and tasks:

```markdown
---
status: draft
---
# Orders CSV Export

### Acceptance Criteria
- AC1: WHEN the user clicks Export, THE SYSTEM SHALL download the filtered orders as CSV.

## Tasks
- [ ] 1. Add the export endpoint
  - Criteria: AC1
```

```bash
npx skills add abianbiya/skills -s speclet    # skill
pi install npm:@abianbiya/speclet             # Pi: skill + live checklist panel
```

[Skill](./speclet/SKILL.md) · [Pi package guide](./speclet-pi/README.md) · [npm](https://www.npmjs.com/package/@abianbiya/speclet)

## AgentGate

**A second opinion from a different AI model.** Before your agent says it's done, another model that hasn't seen the conversation reviews the diff for bugs and security problems.

```text
=== AGENTGATE VERDICT: WARN ===
Findings: 0 block, 2 warn, 0 note

[WARN] C01 (codex · correctness · conf=0.96) agentgate/SKILL.md:22
  Claim:    The unrelated-change fallback can omit committed task changes from review.
```

| Verdict | Meaning |
|---|---|
| `SHIP` | No warnings or blocking problems found |
| `WARN` | Worth fixing, but doesn't block by default |
| `BLOCK` | Fix before you push |

Install the CLI and the skill:

```bash
npm install -g @abianbiya/agentgate
npx skills add abianbiya/skills -s agentgate
```

You need Node.js 20+, git and at least one reviewer: Claude Code, Codex, Pi, Ollama, or an OpenAI-compatible API.

> [!IMPORTANT]
> AgentGate sends your diff to the reviewer you choose, which is usually an external service. Common secret patterns are redacted, but personal data is not. Check the diff first.

[Skill](./agentgate/SKILL.md) · [CLI guide](./agentgate-cli/README.md) · [npm](https://www.npmjs.com/package/@abianbiya/agentgate)

## LLM Audit

**See what Pi really sends to the model.** It measures each request and shows what takes up the space, down to individual tool definitions and system prompt files.

```text
payload 51.8 KiB (~13.2k rough tokens)
  tool schemas  30.6 KiB  59%
  system        20.8 KiB  40%
```

By default it stores sizes, usage and timing only, not your prompts or code.

```bash
pi install npm:@abianbiya/llm-audit
```

Then run `/llm-audit` in Pi, or `/llm-audit html` for a full report.

[Guide](./llm-audit-pi/README.md) · [npm](https://www.npmjs.com/package/@abianbiya/llm-audit)

---

## Installing and updating

| Task | Command |
|---|---|
| Install one skill in this project | `npx skills add abianbiya/skills -s speclet` |
| Install it for all your projects | `npx skills add abianbiya/skills -s speclet -g` |
| Choose from every skill in the repo | `npx skills add abianbiya/skills` |
| Update a skill | Run its install command again |
| Copy it by hand | `npx degit abianbiya/skills/speclet ~/.claude/skills/speclet` |

**New to skills?** A skill is a folder with a `SKILL.md` file that teaches an agent a way of working. The agent can load it when your request matches, so you don't have to explain the process every time.

## Coming soon

- **myunnes-base:** conventions and domain knowledge for building on the UNNES base system.

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/abianbiya/skills/issues).

## Author

Built by [Abi Anbiya](https://github.com/abianbiya), Software Developer at Universitas Negeri Semarang, exploring AI-assisted software development.
