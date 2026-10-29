# PIW-0002: LLM classifier as routing signal

**Status:** In Review — implemented in `extensions/router-auto.ts` on `feature/PIW-0002/llm-classifier-routing-signal`, verified headlessly 2026-10-29; pending interactive HITL
**Priority:** Medium
**Complexity:** Small
**Agent Readiness:** HITL — classifier prompt and tier boundary need a human tuning pass against real sessions
**Blocked By:** PIW-0001 (needs the router extension and its decision log)

## What to build

Replace the PIW-0001 heuristic as the tier-classification signal with a cheap LLM classifier call (`github-copilot/mai-code-1.1-flash`, ~$0.0001 per classification; the ticket's original pick `claude-haiku-5.5` is not in the live Copilot catalog — `claude-haiku-4.5` is the fallback) issued from the router via `ctx.modelRegistry` (`streamSimple()`). The classifier receives the new user turn plus minimal session context and returns a tier (C/M/S) with a confidence.

Robustness requirements: hard timeout on the classification call; any error, timeout, or low-confidence answer falls back to the PIW-0001 heuristic. Classification adds latency before first token, so it must be skippable per scope/config.

To build the training corpus for PIW-0004, log classifier verdict, heuristic verdict, and their disagreements alongside the existing decision log.

## Acceptance criteria

- [x] New user turns are classified by the LLM classifier when enabled (work scope; per-scope toggle)
- [x] Timeout/error/low-confidence falls back to the heuristic silently (verified via forced missing-model run: `classifierSource: "fallback"`, request succeeded)
- [x] Classifier vs heuristic disagreements are logged (`disagree`, `heuristicTier`, `llmTier` fields)
- [x] Classification cost is visible in the log (`classifierCost`, measured $0.000068/call) and stays under a configurable per-turn budget (`maxCostUsd`; exceeding it disables the classifier for the session branch)
- [x] Feature can be toggled off per project scope, leaving heuristic-only routing (private scope ships with `enabled: false`)
