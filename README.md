# NHP Pi Workflow

Reusable [Pi coding agent](https://pi.dev) workflow package ported from `opencode-template`.

It provides the same global/project split as the OpenCode setup:

- **Global package**: reusable prompts, skills, role skills, and extensions.
- **Project overrides**: `.pi/settings.json`, `.pi/prompts/`, `.pi/skills/`, `.pi/extensions/`.
- **Project context**: `AGENTS.md`, optional `CONTEXT.md`, and `thoughts/` workflow state.

## Install globally

From this repo:

```bash
./install.sh
```

Or manually:

```bash
pi install ~/projects/dev/nhp/pi
ln -sfn ~/projects/dev/nhp/pi/AGENTS.md ~/.pi/agent/AGENTS.md
```

Optional shell env for project initialization prompts:

```bash
export PI_WORKFLOW_DIR="$HOME/projects/dev/nhp/pi"
```

Fish:

```fish
set -gx PI_WORKFLOW_DIR ~/projects/dev/nhp/pi
```

## Included prompts

Commands from the OpenCode workflow are available as Pi prompt templates:

- `/create-ticket`
- `/research`
- `/plan`
- `/implement`
- `/commit`
- `/review`
- `/discuss`
- `/memory`
- `/handoff`
- `/grill-me`
- `/grill-with-docs`
- `/prototype`
- `/improve-codebase-architecture`
- `/init-workflow`
- `/ticket-from-jira`
- `/ticket-to-jira`

## Included skills

Workflow role skills are loaded directly (see `skills/`). Code review and web research are handled by the pi-subagents builtins `reviewer` and `researcher` — they matched or beat the ported OpenCode roles in side-by-side comparison. `researcher` additionally needs `pi install npm:pi-web-access` (zero-config search works out of the box).

Notable skills adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT):

- `writing-for-agents` — how to write skills, AGENTS.md, and context pointers that agents follow reliably. Ships `scripts/ste-lint.py`, a deterministic linter for its sentence-discipline rules (run `ste-lint.py --help`; aliased as `ste-lint` in the author's dotfiles)
- `to-questionnaire` — turn a decision you're blocked on into an async questionnaire for a stakeholder
- `domain-modeling` — active CONTEXT.md glossary and decision-record discipline (`thoughts/shared/memory/decisions/`)
- `jira-ticket` — push a local ticket to Jira via the jira MCP using fixed templates (User Story, Bug, Task, Spike); drafts in chat, creates after approval
- `to-tickets` — decompose an approved plan/spec into tracer-bullet tickets with blocking edges

## Included subagents (pi-subagents)

The OpenCode subagents run as real child-agent sessions via the `pi-subagents` package (`pi install npm:pi-subagents`). They are exposed through this package's `pi.subagents.agents` manifest entry:

- `codebase-locator` — finds WHERE code lives (grep/find/ls only, no read)
- `codebase-analyzer` — explains HOW code works (read-only)
- `codebase-pattern-finder` — finds similar existing implementations as templates
- `thoughts-locator` — finds thoughts/ documents by type (grep/find/ls only)
- `thoughts-analyzer` — extracts actionable insights from thoughts/ documents

Delegate in plain language (e.g. "use codebase-analyzer to explain X") — no manual invocation needed.

## Included extensions

- `ticket-reminder.ts`: appends ticket status reminders after `git add` / `git commit` bash tool calls.
- `peon-ping.ts`: small CESP/OpenPeon sound player for Pi session, task, progress, error, and rate-limit events.

`peon-ping` reads config from `~/.config/pi/peon-ping/config.json` and packs from `~/.openpeon/packs` by default. Pause/resume with `/peon-ping-pause` and `/peon-ping-resume`.

## Per-project setup

In a repository, run:

```text
/init-workflow PROJ
```

Project-local override example:

```json
// .pi/settings.json
{
  "prompts": ["./prompts"],
  "skills": ["./skills"],
  "extensions": ["./extensions"]
}
```

Use project `AGENTS.md` for repo-specific instructions and `CONTEXT.md` for domain language.
