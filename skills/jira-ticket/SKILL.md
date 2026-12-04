---
name: jira-ticket
description: Push a local ticket from thoughts/shared/tickets/ to Jira via the jira MCP, using the fixed e3n templates (User Story, Bug, Task, Spike). Use when the user wants to create, publish, or push a ticket in Jira, or rework a ticket's wording for Jira.
metadata:
  origin: "Adapted from a colleague's e3n jira-ticket skill; ADF output for the Atlassian Rovo MCP"
---

# Jira Ticket

Turn a local ticket into a Jira ticket. The local ticket is the source. Jira gets the requirement, not the agent workflow.

A good Jira ticket gives the developer the problem's context and says how to recognise it as solved. It does not prescribe the solution.

Templates, ADF recipe, and a worked example: [`templates.md`](templates.md). Read it before drafting.

## Process

1. **Load the ticket.** Read the local ticket file. If it already has a `Jira Reference:`, stop and ask: update that issue or create a new one? Never create a duplicate silently.
2. **Resolve the target.** Jira project key, cloudId, and ticket language come from the `Jira Target:` field, then the project `AGENTS.md`. Ask only for what is missing. Find a cloudId with `jira_getAccessibleAtlassianResources` and projects with `jira_getVisibleJiraProjects`. Default language is German, since the templates are German. A project `AGENTS.md` may override this.
3. **Check the gaps.** Compare the ticket against the mandatory fields below. Ask about missing ones in one message: short, concrete questions. Do not assume, invent, or write open points into the ticket.
4. **Propose epic and priority.** Search open epics with `jira_searchJiraIssuesUsingJql`: `project = KEY AND issuetype = Epic AND statusCategory != Done`. Propose the best match and a priority with one sentence of reasoning. Both are proposals. Always ask if they fit.
5. **Show the draft in chat.** Header with project, type, title, epic, priority. Then the full body in markdown with the template headings in bold and acceptance criteria as `- [ ]`. End by asking whether epic and priority fit and whether to create the ticket as shown.
6. **Create only after explicit approval.** Never before.
7. **Verify and link back.** Read the issue with `jira_getJiraIssue`. Check that panels and checkboxes arrived. Then write `Jira Reference: KEY` into the local ticket and tell the user the issue URL.

If the jira MCP is unavailable, output the body as Jira wiki markup in a code block for pasting and say so.

## Mandatory fields per type

| Type | Must be clear before the draft |
|---|---|
| User Story | Role, wish, and benefit from the user's view. At least one acceptance criterion. |
| Bug | All three: what was done, what was expected, what happened. Where it occurs (system, page, account) if known. At least one acceptance criterion. |
| Task | Problem and goal. At least one acceptance criterion. |
| Spike | The complex problem to research, why it cannot be built or estimated without research, and the form of the result (proof of concept, documented decision, estimate). At least one acceptance criterion describing the research result, not the finished solution. |

Optional in all types: Abgrenzungskriterien, Informationen, Technische Hinweise / Konzeption, Testhinweise. Do not ask about optional sections.

A Spike is research, not a bucket for open questions. If a question or a short alignment settles it, it is not a Spike.

## Mapping from the local ticket

| Local ticket | Jira |
|---|---|
| `Type` | Issue type. Check names with `jira_getJiraProjectIssueTypesMetadata`; Spike falls back to Task if the project has no Spike type. |
| Title | Summary |
| User story (role, capability, benefit) | Als / möchte ich / um |
| Reproduction (Bug) | The three bug questions |
| Problem Statement, Desired Outcome | Problem / Erwartung / Ziel. Only what adds context beyond the story or bug questions. |
| Acceptance Criteria | Akzeptanzkriterien as checkboxes. Rewrite Given/When/Then as one testable business statement each. |
| Out of Scope | Abgrenzungskriterien |
| References | Informationen |
| Technical Hints, Test Hints | Technische Hinweise / Konzeption, Testhinweise |
| Priority | Priority proposal |

Stay local, never push: Agent Readiness, Complexity, Blocked By, Vertical Slice, Implementation Plan, Technical Questions, Documentation Updates, Status.

Open business questions must be answered before the push. Do not ship them in the ticket.

## Writing rules

- **Als / möchte ich / um:** always from the user's view, never the system's or the developer's. Three lines, keywords bold.
- **Problem / Erwartung / Ziel:** Problem is today's state and its damage. Erwartung is the observable behaviour afterwards. Ziel is the business benefit. In User Story and Bug, fill only what helps beyond the story or bug questions. In Task and Spike, Problem and Ziel are the core.
- **Acceptance criteria:** always checkboxes. One testable, business-worded statement each, usually two to five. If a criterion holds in several places, list the places as indented checkboxes below it.
- **Abgrenzungskriterien:** only what the user said is out of scope or what follows clearly from their input.
- **Technische Hinweise and Testhinweise:** only when certain: stated by the user, or backed by a linked ticket or document. No solution designs, no guessed field names, paths, or configuration.
- **Empty sections stay.** Keep heading and empty placeholder so someone can fill it in refinement. The lines Problem, Erwartung, Ziel stay too when empty.
- **Title:** short and concrete, names place and result.
- **Style:** short sentences, plain words, one statement per sentence, readable in one minute. Avoid anything that reads like AI: sentences packed with detail, parenthesis chains, numbers or parameters nobody named, invented scope, ten criteria where two do. Prefer one criterion fewer than one the user did not ask for.
- **Language rules (German default):** no dashes as a style device. The product name avanta is always lowercase. Headings, order, and wording of the templates are kept exactly, because the team reads them in refinement at the same place every time.

## Creating the issue

Use `jira_createJiraIssue` with `contentFormat: "adf"` and the description as an ADF document. Markdown cannot produce the coloured panels or task checkboxes, and this MCP does not accept HTML. The recipe is in `templates.md`.

- Epic: set `parent` to the epic key. If the call rejects it, retry with `additional_fields: {"parent": {"key": "EPIC-1"}}`.
- Priority: `additional_fields: {"priority": {"name": "..."}}`. If unsure of valid names, read them with `jira_getJiraIssueTypeMetaWithFields`.
- If the issue is created but the description looks wrong, fix it with `jira_editJiraIssue`. Do not create a second issue.

Creating is not idempotent. After an error or timeout, search the project for the summary before retrying.
