# PIW-0002: LLM classifier as routing signal

**Status:** Open
**Priority:** Medium
**Complexity:** Small
**Agent Readiness:** HITL — classifier prompt and tier boundary need a human tuning pass against real sessions
**Blocked By:** PIW-0001 (needs the router extension and its decision log)

## What to build

Replace the PIW-0001 heuristic as the tier-classification signal with a cheap LLM classifier call (`github-copilot/claude-haiku-5.5`, ~$0.0001 per classification) issued from the router via `ctx.modelRegistry` (`streamSimple()`). The classifier receives the new user turn plus minimal session context and returns a tier (C/M/S) with a confidence.

Robustness requirements: hard timeout on the classification call; any error, timeout, or low-confidence answer falls back to the PIW-0001 heuristic. Classification adds latency before first token, so it must be skippable per scope/config.

To build the training corpus for PIW-0004, log classifier verdict, heuristic verdict, and their disagreements alongside the existing decision log.

## Acceptance criteria

- [ ] New user turns are classified by the LLM classifier when enabled
- [ ] Timeout/error/low-confidence falls back to the heuristic silently (request still routes)
- [ ] Classifier vs heuristic disagreements are logged
- [ ] Classification cost is visible in the log and stays under a configurable per-turn budget
- [ ] Feature can be toggled off per project scope, leaving heuristic-only routing
