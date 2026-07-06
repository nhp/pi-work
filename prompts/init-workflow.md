---
description: "Initialize the workflow template in the current project. Creates thoughts/ directories, copies scripts, and optionally generates a starter AGENTS.md."
---

# Initialize Workflow

Set up the Pi workflow package in the current project with ticket prefix: **$ARGUMENTS**

## Validation

1. **Prefix is required.** If `$ARGUMENTS` is empty, ask the user for a ticket prefix (e.g., PROJ, MATI, HUB). Explain that this is used for ticket numbering like `MATI-0001`.

2. **Check for existing setup.** If `thoughts/shared/tickets/` already exists, warn the user and ask if they want to overwrite or skip.

3. **Check for PI_WORKFLOW_DIR.** The environment variable must be set to find the skeleton files. If not set, tell the user:
   > Set PI_WORKFLOW_DIR to your Pi workflow repository path.
   > fish: `set -gx PI_WORKFLOW_DIR ~/projects/dev/nhp/pi`
   > bash: `export PI_WORKFLOW_DIR="~/projects/dev/nhp/pi"`

## Step 1: Create Directory Structure

Create these directories:
```
thoughts/shared/tickets/
thoughts/shared/discussions/
thoughts/shared/plans/
thoughts/shared/research/
thoughts/shared/reviews/
thoughts/shared/memory/concepts/
thoughts/shared/memory/decisions/
thoughts/.secrets/
scripts/
```

Create `.gitkeep` files in each `thoughts/shared/` subdirectory and in `thoughts/.secrets/`.

Also create a starter memory index file at `thoughts/shared/memory/index.md` (copy from template example if available).

## Step 2: Write Ticket Prefix

Write the prefix to `thoughts/.ticket-prefix`:
```
$ARGUMENTS
```

(Just the prefix string, no newline or whitespace)

## Step 2b: User Acronym (optional)

Ask the user if they want to use a **user acronym** for branch naming. Explain:
> A user acronym is a short personal identifier (e.g., "nhp", "jd", "mw") used in branch names to identify who owns a branch. This is useful in team environments.
>
> With acronym: `feature/nhp/PROJ-0001/add-feature`
> Without acronym: `feature/PROJ-0001/add-feature`

- If the user wants an acronym: ask for the acronym string, then write it to `thoughts/.user-acronym` (just the acronym, no newline or whitespace).
- If the user does not want one: skip this step. Do NOT create `thoughts/.user-acronym`.

## Step 3: Copy Scripts

Copy the scripts from the template skeleton into `scripts/`:
- `$PI_WORKFLOW_DIR/project-skeleton/scripts/ticket.sh` → `scripts/ticket.sh`
- `$PI_WORKFLOW_DIR/project-skeleton/scripts/next-ticket.sh` → `scripts/next-ticket.sh`
- `$PI_WORKFLOW_DIR/project-skeleton/scripts/open_tickets.sh` → `scripts/open_tickets.sh`
- `$PI_WORKFLOW_DIR/project-skeleton/scripts/credentials.sh` → `scripts/credentials.sh`
- `$PI_WORKFLOW_DIR/project-skeleton/scripts/worktree.sh` → `scripts/worktree.sh`

Make them executable: `chmod +x scripts/*.sh`

## Step 3b: Credentials Setup (optional)

Copy the credentials example file:
- `$PI_WORKFLOW_DIR/project-skeleton/thoughts/.credentials.example` → `thoughts/.credentials.example`

Copy the secrets example file:
- `$PI_WORKFLOW_DIR/project-skeleton/thoughts/.secrets.example` → `thoughts/.secrets.example`

Ask the user if they want to set up project credentials now. Explain:
> There are two credential systems:
>
> **1. Agent credentials** (`thoughts/.credentials`) — TOML format for agent runtime access via `./scripts/credentials.sh`. Used for login credentials, API keys the agent needs during tasks.
>
> **2. MCP server secrets** (`thoughts/.secrets/`) — Individual files for project-specific external tool credentials. Pi does not load MCP servers by default; use skills/extensions that know how to read these files.
>
> Example TOML format (thoughts/.credentials):
> ```toml
> [basic-auth]
> username = "joe"
> password = "doe"
> ```
>
> Example secrets files (thoughts/.secrets/):
> ```
> echo -n "your-email@example.com" > thoughts/.secrets/atlassian-email
> echo -n "your-api-token"         > thoughts/.secrets/atlassian-api-token
> ```

- If yes: copy `thoughts/.credentials.example` to `thoughts/.credentials` and let the user edit it. Ask which external tools they want to configure and create the corresponding secret files.
- If no: skip. They can set it up later by copying the example files.

## Step 3c: Project Pi Config (optional)

Create `.pi/settings.json` only when the project needs overrides. For most repos, the global Pi package provides prompts, skills, and extensions.

If project-local overrides are useful, create:

```json
{
  "prompts": ["./prompts"],
  "skills": ["./skills"],
  "extensions": ["./extensions"]
}
```

Explain the layered config pattern:
> Global Pi package: reusable workflow prompts, skills, and extensions.
> Project `.pi/`: repo-specific overrides or additions.
> Project `AGENTS.md` and optional `CONTEXT.md`: repo-specific instructions and domain language.

## Step 3d: Thoughts .gitignore

Copy the thoughts gitignore:
- `$PI_WORKFLOW_DIR/project-skeleton/thoughts/.gitignore` → `thoughts/.gitignore`

This ensures `.ticket-prefix`, `.user-acronym`, `.credentials`, and `.secrets/*` contents are gitignored while keeping the `.secrets/.gitkeep` tracked.

**If the file already exists:** Check if it already covers `.secrets/*`. If not, suggest appending the missing patterns.

## Step 3e: Memory Starter Templates

Copy memory starter templates from the skeleton:
- `$PI_WORKFLOW_DIR/project-skeleton/thoughts/shared/memory/index.md.example` → `thoughts/shared/memory/index.md` (if target doesn't exist)
- `$PI_WORKFLOW_DIR/project-skeleton/thoughts/shared/memory/decisions/decision-template.md.example` → `thoughts/shared/memory/decisions/decision-template.md.example` (if target doesn't exist)

If `thoughts/shared/memory/index.md` already exists, preserve it and skip copying.

Explain usage briefly:
> This memory layer is for cross-ticket continuity.
>
> - `index.md` is a curated retrieval map.
> - `concepts/` stores durable invariants/pitfalls.
> - `decisions/` stores ADR-lite rationale and supersession history. Write a decision only when it is hard to reverse, surprising without context, and the result of a real trade-off.

## Step 4: Symlink AGENTS-base.md

Create a symlink for the shared development standards file:
```
ln -sf $PI_WORKFLOW_DIR/AGENTS-base.md AGENTS-base.md
```

This file contains universal rules (security, git discipline, implementation discipline, conventions) and stays up-to-date automatically via the symlink.

**If the symlink already exists and points to the correct target:** Skip and confirm it's correct.

## Step 4b: Generate AGENTS.md (optional)

Check if an `AGENTS.md` file exists in the project root.

- **If it exists:** Skip this step. Tell the user their existing AGENTS.md is preserved. Remind them it should reference `AGENTS-base.md` at the top.
- **If it doesn't exist:** Copy `$PI_WORKFLOW_DIR/AGENTS.md.example` to `AGENTS.md` in the project root. Tell the user to customize it for their project.

## Step 4c: Generate CONTEXT.md (optional)

Check if a `CONTEXT.md` file exists in the project root.

- **If it exists:** Skip. Tell the user their existing CONTEXT.md is preserved.
- **If it doesn't exist:** Ask the user if they want to create a `CONTEXT.md` for domain vocabulary. If yes, copy `$PI_WORKFLOW_DIR/project-skeleton/CONTEXT.md.example` to `CONTEXT.md`. If no, skip — it can always be created later.

Explain briefly:
> `CONTEXT.md` defines your project's domain language — precise terms, relationships, and resolved ambiguities. Agents read it before starting work and use its vocabulary in code, commits, and documentation.

## Step 5: Update .gitignore (optional)

If a `.gitignore` file exists, check if it already contains `thoughts/.ticket-prefix`. If not, suggest adding:
```
# Workflow template
thoughts/.ticket-prefix
thoughts/.user-acronym
```

If `thoughts/.user-acronym` was created in Step 2b, make sure it's included too.

Ask the user before modifying `.gitignore`.

## Step 6: Summary

Tell the user what was created and suggest next steps:

```
Workflow initialized with prefix: [PREFIX]

Created:
  thoughts/shared/{tickets,discussions,plans,research,reviews,memory/}
  thoughts/shared/memory/index.md
  thoughts/shared/memory/{concepts,decisions}/
  thoughts/shared/memory/decisions/decision-template.md.example
  thoughts/.ticket-prefix
  thoughts/.gitignore
  thoughts/.credentials.example
  thoughts/.secrets.example
  thoughts/.secrets/.gitkeep
  [thoughts/.user-acronym (if configured)]
  [thoughts/.credentials (if configured)]
  scripts/{ticket.sh,next-ticket.sh,open_tickets.sh,credentials.sh,worktree.sh}
  [.pi/settings.json (if generated)]
  AGENTS-base.md → $PI_WORKFLOW_DIR/AGENTS-base.md (symlink)
  [AGENTS.md (if generated)]
  [CONTEXT.md (if generated)]

Next steps:
  1. Customize AGENTS.md for your project
  2. Add project-local `.pi/settings.json` only if this repo needs overrides
  3. Set up secrets if this project uses external tools: see thoughts/.secrets.example
  4. Set up agent credentials: cp thoughts/.credentials.example thoughts/.credentials
  5. Create your first ticket: /create-ticket
  6. View open tickets: run ./scripts/open_tickets.sh
  7. For parallel work: ask the agent to "create a worktree for TICKET"
```
