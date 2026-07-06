---
description: "Stress-test an idea or plan against the codebase, CONTEXT.md, and prior decisions before creating tickets or implementation plans."
argument-hint: "<idea|plan|ticket|document>"
---

# Grill With Docs

Grill the user on: **$ARGUMENTS**

Load the **grill-with-docs** skill and follow it exactly.

If `$ARGUMENTS` is empty, ask the user what idea, plan, ticket, or document they want to stress-test.

This is an upstream clarification workflow. Do not implement production code. The durable output is clarified decisions, updated domain language, decision records, or a clearer ticket/plan.
