# PIW-0006: `personal/auto` multi-provider router for private projects

**Status:** Done — implemented and live-verified (2026-11-03)
**Priority:** Medium
**Complexity:** Low
**Agent Readiness:** AFK — mechanical once PIW-0001 patterns exist
**Blocked By:** None

## What to build

A companion virtual model to `router/auto` (PIW-0001) for **non-work** projects, registered under the synthetic provider `personal` so it is always listed as `personal/auto`. Where `router/auto` is bound to the metered github-copilot channel, `personal/auto` must only ever use the operator's private accounts: `openai-codex` (ChatGPT sign-in) and `zai-coding-cn`.

## Decisions

- **Separate virtual model, not a router/auto scope.** PIW-0001 sketched a "private" scope keyed by path prefix. Rejected: path-prefix scope guessing is fragile (a work path misclassified would spend private quota and vice versa). An explicit `personal/auto` selection — set via project-local `.pi/settings.json` — makes the credential boundary a deliberate per-project choice.
- **Synthetic provider `personal`** (no physical provider uses that ID), so the model is always listed regardless of which physical providers are currently signed in. Candidates are gated with `ctx.modelRegistry.hasConfiguredAuth()` at route time; a signed-out provider is skipped, never errors.
- **Thinking level is the routing signal** (no heuristic classifier — the work router's classifier is Copilot-specific and out of scope here):
  - low → `zai-coding-cn/glm-5.3-flash` → `glm-4.6v` → `gpt-5.6-luna` (cheap/fast)
  - medium → `openai-codex/gpt-5.6-sol` → `zai-coding-cn/glm-5.3` → `gpt-5.6-terra` (best cost/quality)
  - high → `openai-codex/gpt-6.1-sol` → `gpt-6-sol` → `glm-5.3` (strongest)
- Continuations stay sticky (prompt-cache validity); retries first try the remaining candidates of the failed model's tier; `direct` requests (summaries) go to the cheap tier.
- Routing decisions append to `~/.pi/agent/personal-router-log.jsonl` (separate from the work router's log); `scripts/personal-routing-eval.py` summarizes the distribution.

## Export story

The router ships in three places:

- `extensions/personal-auto.ts` — active in this repo's package (loaded globally via the `packages` entry)
- `project-skeleton/.pi/settings.json` — personal-project default (`defaultProvider: personal`, `defaultModel: auto`)
- `templates/personal-auto/` — self-contained copy (extension + `.pi/settings.json` + eval script + README) to bootstrap the same setup on another host running this workflow package

## Acceptance criteria

- [x] `personal/auto` appears in `--list-models` regardless of provider sign-in state
- [x] Live request routes to a credentialled physical model (`gpt-5.6-sol` observed) and answers
- [x] Every route appends a JSONL record with reason, selected model, thinking, tier
- [x] Eval script summarizes the log
- [x] Template directory is self-contained and documented
