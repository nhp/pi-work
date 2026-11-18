# PIW-0007: local llama.cpp tier for `router/auto` and `personal/auto`

**Status:** In Progress — code landed; live verification gated on seneca llama router (LOCAL-LLM.md phases 0–2)
**Priority:** Medium
**Complexity:** Low
**Agent Readiness:** AFK for the code; live gate needs the seneca llama server running
**Blocked By:** soft — LOCAL-LLM.md phases 0–2 (llama.cpp install + router service on seneca)

## What to build

Route the cheap tier of both auto routers to a **local model on seneca**
(quota relief: github-copilot is the metered work channel; shannon/private
usage burns quota on trivial turns). Local candidate must fail soft: when the
llama.cpp provider is not configured, the router skips it and falls back to
the existing cloud candidates — a turn never fails over a missing local model.

## Decisions

- **Provider-qualified tier entries in `router/auto`** (`provider:id`, same
  convention as shannon's `SHANNON_AI_MODEL`, split on the first colon).
  Bare IDs keep resolving within the scope provider. This adds the per-tier
  provider capability PIW-0001 left out (scopes are per-provider; a mixed
  local/copilot ladder needs it per tier).
- **`personal/auto` already has per-candidate providers** — the local model
  simply becomes the first `low` candidate. Gated by
  `hasConfiguredAuth()` like the others; whether an unauthenticated llama.cpp
  provider passes that gate is a live-verification question (if not, gate on
  `find()` result only for the local candidate).
- **Model ID contract:** the entry must match the name reported by pi's
  `/llama` model list on the router (filename/preset-derived). Placeholder is
  `qwen3-4b`; confirm after LOCAL-LLM phase 1 and adjust in one line.
- Local model is C/low tier only. M/S stay cloud — deep agentic loops from a
  4B local model would cost more time than they save quota.

## Acceptance criteria

- [x] `router/auto` resolves provider-qualified entries (unit-level: eval
      harness / manual trace)
- [ ] `personal/auto` low tier tries llama.cpp first, falls back when absent
- [ ] Live on seneca: trivial turn (`was ist …`) routes to the local model and
      answers; `router-log.jsonl` shows `llama.cpp/…` as provider
- [ ] Live: with llama router stopped, the same turn falls back to the cloud
      candidate without an error turn
- [ ] `routing-eval.py` / `personal-routing-eval.py` still parse the logs

## References

- LOCAL-LLM.md (remote-working-setup repo): hardware budget, rollout phases,
  exposure rules
- PIW-0001 (router/auto), PIW-0006 (personal/auto)
