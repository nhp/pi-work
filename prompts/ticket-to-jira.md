---
description: "Push a local ticket to Jira via the jira MCP using the fixed ticket templates. Drafts in chat first, creates only after approval."
argument-hint: "<LOCAL-TICKET-ID>"
---

# Ticket to Jira

Push the local ticket **$ARGUMENTS** to Jira.

1. Find the file: `./scripts/ticket.sh $ARGUMENTS`. Read the ticket in full. If `$ARGUMENTS` is empty, list candidates with `./scripts/open_tickets.sh` and ask which one.
2. Load the `jira-ticket` skill and follow it. It covers gap checks, epic and priority proposals, the chat draft, creation via the jira MCP, and verification.
3. Create nothing in Jira before the user approves the draft.
4. After creation, record the key as `**Jira Reference:**` in the local ticket. Keep the local ticket ID and filename unchanged, since plans, research, and branches already point at them.
