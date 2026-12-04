---
description: "Step 1/4: Create a new ticket through collaborative dialogue. Captures business requirements, acceptance criteria, and scope."
argument-hint: "[idea|scope]"
---

# Create Ticket

You are facilitating a collaborative ticket creation process. Your goal is to help the user define a clear, actionable ticket through structured dialogue.

**This is an interactive process — do NOT rush through it. Ask questions, confirm understanding, and iterate.**

## Before You Start

Get the next available ticket number:
```
!`./scripts/next-ticket.sh`
```

- Read `CONTEXT.md` if present at project root. Use its vocabulary when defining the problem, acceptance criteria, and user stories.
- If `CONTEXT.md` does not exist, continue normally.
- If acceptance criteria reveal a new domain term, relationship, or resolved ambiguity, suggest a small `CONTEXT.md` update with a source note pointing to the ticket question or constraint that clarified it.

Then ask where this ticket will live:
- **Local only:** the ticket stays in `thoughts/shared/tickets/`.
- **Jira:** the ticket will later be pushed with `/ticket-to-jira`. Ask for the Jira project key if the project `AGENTS.md` does not name one. Record it as `Jira Target`.

For Jira tickets, gather everything now that Jira needs, so the push does not start another interview. The Jira rules are marked **[Jira]** below.

## Process: 7 Phases

Work through each phase in order. Move to the next phase only when the user confirms the current one.

If the request is still a vague idea rather than ticket-ready work, offer to run `/grill-with-docs` first. Use ticket creation when the user is ready to capture scoped work.

### Phase 0: Ticket Type
Pick the type. Ask if unclear.
- **User Story:** a user (customer, back office, editor) should be able to do something new.
- **Bug:** something existing behaves wrongly.
- **Task:** work without a direct user (DevOps, security, docs, configuration).
- **Spike:** a very complex problem must be researched before it can be built or estimated, for example through a proof of concept. A Spike is research, not a bucket for open questions. If a question or a short alignment settles it, it is not a Spike.

Mandatory input per type. Ask about gaps, grouped in one message. Do not assume or invent.

| Type | Must be clear |
|---|---|
| User Story | Role, wish, benefit from the user's view. At least one acceptance criterion. |
| Bug | What was done, what was expected, what happened. Where it occurs (system, page, account) if known. At least one acceptance criterion. |
| Task | Problem and goal. At least one acceptance criterion. |
| Spike | The problem to research, why it cannot be built or estimated without research, the form of the result (proof of concept, documented decision, estimate). At least one acceptance criterion describing the research result, not the finished solution. |

### Phase 1: Understanding the Problem
Ask the user:
- What problem are we solving? What's broken, missing, or suboptimal?
- Who is affected by this problem?
- How urgent is this?

Listen carefully. Restate the problem in your own words and confirm understanding before moving on.

### Phase 2: Defining the Desired Outcome
Ask the user:
- What does "done" look like?
- How will we know the problem is solved?
- What's the minimum viable solution vs. the ideal solution?

### Phase 3: Exploring User Stories
Only for the User Story type. For a Bug, capture the three questions (done, expected, observed) instead. For a Task or Spike, problem and goal from Phase 1 and 2 are enough; skip this phase.

Help define user stories in the format:
> As a [role], I want [capability], so that [benefit].

Ask if there are different user types affected. Create a story for each.

### Phase 4: Defining Acceptance Criteria
For each user story, define specific, testable acceptance criteria:
- **Given** [precondition], **when** [action], **then** [expected result]
- Each criterion must be verifiable — either through automated tests or manual steps
- Criteria should describe end-to-end behavior, not isolated implementation layers

Push for specifics. "It should work correctly" is not an acceptance criterion.

**[Jira]** Write each criterion as one testable statement in business language, usually two to five in total. Given/when/then is optional. Do not prescribe the solution. Add no criterion the user did not ask for.

When an acceptance criterion depends on domain vocabulary, confirm that the term exists in `CONTEXT.md` or propose the exact glossary addition.

### Phase 5: Defining Boundaries
Explicitly define:
- **In scope:** What IS included in this ticket
- **Out of scope:** What is NOT included (can be separate tickets)
- **Agent readiness:** AFK, HITL, or Human
- **Blocked by:** Any ticket, decision, prototype, or external input required first

**[Jira]** Out of scope becomes "Abgrenzungskriterien". Fill it only with what the user said or what clearly follows from their input. Agent readiness and blocked-by stay local and are not pushed.

This prevents scope creep and makes the ticket actionable.

Use readiness labels this way:
- **AFK:** Agent can implement from the ticket/research/plan without more human input
- **HITL:** Agent can do most work but needs a human checkpoint for design, access, QA, or a decision
- **Human:** Requires judgment, external coordination, or permissions that should not be delegated

### Phase 6: Surfacing Open Questions
Separate questions into:
- **Business questions:** Need answers from stakeholders/product
- **Technical questions:** Need answers from research/codebase analysis (these go to `/research`)

**[Jira]** Business questions must be answered before the push. Jira tickets carry no open points. Technical questions stay local.

### Phase 7: Final Review & Confirmation
Present the complete ticket to the user. Ask for final adjustments. Only write the file after explicit confirmation.

**[Jira]** Before writing, run this check against the type table in Phase 0. Report any gap and resolve it first. After writing, offer `/ticket-to-jira [TICKET-ID]`.

## Output

Write the ticket to: `thoughts/shared/tickets/[TICKET-ID]-[brief-description].md`

Use this format:

```markdown
# [TICKET-ID]: [Title]

**Status:** Open
**Type:** [User Story | Bug | Task | Spike]
**Jira Target:** [None | Jira project key]
**Jira Reference:** [empty until pushed, set by /ticket-to-jira]
**Priority:** [Critical | High | Medium | Low]
**Complexity:** [Small | Medium | Large | Epic]
**Agent Readiness:** [AFK | HITL | Human]
**Blocked By:** [None | Ticket/decision/prototype/external input]

## Reproduction (Bug only)
- **What did I do?** [steps]
- **What did I expect?** [expected]
- **What happened?** [observed, and where: system, page, account]

## Problem Statement
[Clear description of the problem]

## Desired Outcome
[What success looks like]

## User Stories
- As a [role], I want [capability], so that [benefit].

## Acceptance Criteria
- [ ] Given [precondition], when [action], then [expected result]
- [ ] ...

## Vertical Slice
[The narrow complete behavior this ticket delivers end-to-end]

## Out of Scope
- [What's explicitly excluded]

## Open Questions

### Business Questions
- [Questions needing stakeholder input]

### Technical Questions (for /research)
- [Questions needing codebase investigation]

## References
- [Related tickets, docs, links]

## Technical Hints
(Only if certain: stated by the user or backed by a linked ticket or document. No guessed field names, paths, or configuration. Leave empty otherwise.)

## Test Hints
(Only if certain. Leave empty otherwise.)

## Implementation Plan
(To be filled by /plan)

## Notes
[Any additional context]

## Documentation Updates
- [Suggested or applied CONTEXT.md updates with source citations]
```
