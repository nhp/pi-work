# PIW-0001: Heuristic `router/auto` virtual model with project-scoped tier tables

**Status:** Done — merged to main (`0861c63`), HITL-verified by the operator across multiple interactive sessions (2026-10-20)
**Priority:** High
**Complexity:** Medium
**Agent Readiness:** HITL — design-sensitive; routes every request once adopted, so a human reviews the routing table and phase logic before it lands
**Blocked By:** None (can start immediately)

## What to build

A pi extension (`extensions/` in this repo) that registers a virtual model `router/auto` using `pi.registerVirtualModel` (see pi docs `virtual-models.md` and `examples/extensions/jev-router.ts` in the pi package). Once the user selects `router/auto`, every request is routed to a physical model by tier instead of pinning one model for the whole session.

Tier ladder for the **work** scope (github-copilot models only — Copilot is the metered channel, so this is where routing saves real money):

- **C tier** (`mai-code-1.1-flash` for locators, `gemini-3.8-flash` for analyzers, thinking low): trivial turns — lookups, summaries, small transformations
- **M tier** (`gpt-5.3-codex`, thinking medium): routine implementation and research turns
- **S tier** (`kimi-k3`, thinking high): planning, ambiguous debugging, architecture
- **S+ tier** (anything pricier than kimi-k3 that appears in the catalog): never auto-routed; explicit manual selection only

**Scope of control:** the router governs main-loop turns of sessions that selected `router/auto`. Delegated subagents keep their own model resolution via `subagents.agentOverrides` in settings — the two mechanisms must not fight each other.

**Registry validation & upward fallback:** tier models are resolved through `ctx.modelRegistry` at route time, never assumed to exist (the live Copilot catalog drifts; a stale models-store already burned us twice). If a tier's model is absent, fall back to the next higher tier's model — never fail the request, never silently fall *down* a tier.

**Context-window guard:** before routing down-tier, compare current conversation size with the target model's `contextWindow`. If the conversation exceeds a configurable threshold (default 60%) of the target window — which would force compaction and wipe the prompt cache — stay on the higher tier instead.

**Configuration:** tier tables and project scopes are plain data at the top of the extension file for v0 (no new config file format). Routing decisions are logged to `~/.pi/agent/router-log.jsonl`.

Routing behavior:

- `reason: "user"` turns get classified by a deterministic heuristic (message shape, task keywords, tool/test signals in the transcript) into C/M/S
- `continuation` requests stay sticky to the model that started the turn (prompt-cache validity)
- `retry` after failure escalates one tier; context-overflow or provider-overload errors may fail over to another model (the `failed.message.errorMessage` signal exists for this)
- Plan→build phase split via router state: the S tier plans and makes the first edit, then hands the turn to M (jev-router pattern — one deliberate cache miss)
- The virtual thinking level acts as the user's manual override: `off`/`low` biases one tier down, `high`/`xhigh` forces S for that turn
- Every routing decision is appended to a JSONL log: timestamp, session, reason, heuristic features, chosen tier/model, thinking level. This log is the future training corpus for PIW-0004

**Project-scoped mappings ("work" vs "private"):** the tier tables are config-driven and keyed by a scope derived from the project directory (e.g. path-prefix mapping in the extension config). The work scope routes within github-copilot only; a second scope (e.g. private projects) can map tiers to other providers (openai-codex, zai-coding-cn) without code changes. Ship both scopes; the private table may initially mirror work except for the default provider.

## Acceptance criteria

- [ ] `router/auto` appears in `/model` and the footer shows the routed physical model per turn
- [ ] Continuation requests reuse the turn's initial model (no mid-loop cache breakage)
- [ ] A failed request escalates one tier on retry; context overflow can fail over
- [ ] Thinking `off`/`low` biases down, `high`/`xhigh` forces S for the planning turn
- [ ] Never routes to models pricier than kimi-k3 automatically
- [ ] Tier models resolved via `ctx.modelRegistry`; a missing tier model falls back one tier up and is logged, never errors the request
- [ ] Down-routing is skipped when the conversation exceeds ~60% of the target model's context window
- [ ] Routing decisions logged as JSONL with reason, tier, features, chosen model
- [ ] Work scope routes exclusively within github-copilot models; a second, config-driven scope exists
- [ ] Disabling/unloading the extension leaves `defaultModel: kimi-k3` behavior untouched

## Implementation status (2026-10-20)

Implemented in `extensions/router-auto.ts`. Verified headlessly (`pi --print --model github-copilot/auto`):

- [x] Registration: `pi --list-models` lists `github-copilot/auto`
- [x] C classification: trivial question routed to `mai-code-1.1-flash:low`, correct answer, logged
- [x] S classification: architecture prompt routed to `kimi-k3:high`; continuation stayed sticky; transcript records the dispatched physical model and cost
- [x] JSONL decision log written to `~/.pi/agent/router-log.jsonl`

Pending HITL verification in an interactive session:

- [ ] Footer shows the routed physical model per turn
- [ ] Phase flip after first edit (planning on S -> implementation on M)
- [ ] Test-failure escalation to S
- [ ] Retry/overflow failover
- [ ] Context-window guard on long sessions (skip down-routing above 60% of target window)
- [ ] Registry fallback when a tier model vanishes (rename a tier model in the file to simulate)
