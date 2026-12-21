---
name: speclet
description: "Plan and implement small features in one spec file with a single approval gate. Use when a full SpecFlow workflow would be excessive, when the user asks for a todo list or plan, or when a feature should be prepared before building."
---

# Speclet

One spec file, one approval gate, then validated execution of the full checklist. Also use it when the user asks for a todo list or a prepared plan for a feature: the task checklist is that todo list, and it stays small. Offer SpecFlow when risk, coupling, or migration complexity warrants separate requirements and design reviews. Do not switch workflows without the user's agreement.

## Planning and Approval

Use `.speclet/{feature-name}.md` with a descriptive kebab-case name. If `.speclet/context.md` exists, load it for project conventions; never create it automatically. Reuse unchanged context already in the session.

Start drafting without an unsolicited workflow explanation. Ask only questions whose answers materially change the spec, paired with recommendations. Capture requirements, testable acceptance criteria, design notes, and coding tasks together, then present the draft for explicit approval before implementation. Apply feedback and seek approval of the revised draft. A status label alone is not proof of user approval.

Use stable criterion IDs and task references. Put only the task number and a short action title on each checkbox line. Put a concise description, verification, criterion references, and any dependencies in indented sub-bullets below it; checklist interfaces display the title only. List tasks in the preferred execution order. Record prerequisites with `Depends on: {task IDs}` and resolve missing or cyclic dependencies during planning. Keep deployment and documentation work out of the coding checklist.

## File Format

```markdown
---
status: draft
---
# {Feature Name}

## Requirements
As a {role}, I want {capability}, so that {benefit}.

### Acceptance Criteria
- AC1: WHEN {trigger}, THE SYSTEM SHALL {observable response}.
- AC2: IF {edge case}, THE SYSTEM SHALL {observable response}.

## Design Notes
- {Approach, key decisions, affected files/modules, and relevant checks}

## Tasks
- [ ] 1. {Short action title}
  - {Concise coding scope and verification}
  - Criteria: AC1
- [ ] 2. {Short action title}
  - {Concise coding scope and verification}
  - Criteria: AC2
  - Depends on: 1

## Outcome
{Validation evidence, approved deviations, surprises, and follow-ups}
```

Criteria use EARS-lite forms such as WHEN/IF/WHILE ... THE SYSTEM SHALL ..., with specific, measurable behavior. Keep the document proportionate to the feature rather than meeting fixed task or question counts.

## Execution

After approval, execute the full checklist in dependency order unless the user requested narrower scope. Read the speclet once at execution start, then reuse unchanged context; refresh relevant changes or recover the full context if lost. Start or resume with the first unchecked task whose prerequisites are satisfied. This lightweight workflow does not prescribe subagent orchestration.

For each task, verify its referenced criteria, conformance to design notes, and relevant project tests, lint, or type checks before checking its box. Include tests for changed testable behavior. Resolve tasks that cannot independently satisfy their criteria during planning rather than marking partial validation as a pass.

Fix validation failures within approved scope and revalidate. If a task is blocked, a required check cannot run, or a material change is needed, leave that task and its dependents unchecked. Record the blocker and continue independent tasks within the approved scope. Report outstanding blockers with evidence and a proposed next step. Revisions to approved scope return to draft and require approval before the affected work resumes. Outcome cannot authorize deviations after the fact.

After all tasks pass, verify the acceptance criteria across the integrated feature and fill Outcome with actual results. Report the changed files, checks, results, and remaining follow-ups without requiring a reply. Leave status unchanged unless the user explicitly chooses a finishing action. Mark done only after the user confirms completion following full validation.

- **done** — set `status: done`; the file stays at its path.
- **leave as-is** — keep `status: in-progress` and stop.
- **archive** — set `status: archived` and move the file to `.speclet/archive/{filename}`. If the move fails, leave the file in place with its previous status and report the failure.

For narrower execution requests, report and stop at the requested boundary.

## Status

Store status in YAML frontmatter: `draft` while awaiting approval, `approved` after explicit approval, `in-progress` when execution starts, `done` once the user confirms completion after full validation, and `archived` for a speclet the user retires. Preserve unrelated metadata and content. Status changes keep the file at its current path, except archiving, which moves it to `.speclet/archive/` — a directory the panel does not scan.
