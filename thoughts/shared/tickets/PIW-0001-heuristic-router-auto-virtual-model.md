# PIW-0001: Heuristic `router/auto` virtual model with project-scoped tier tables

**Status:** Open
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
- **S+ tier** (`gpt-6-astra`, opus/fable class): never auto-routed; explicit manual selection only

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
- [ ] Never routes to S+ models automatically
- [ ] Routing decisions logged as JSONL with reason, tier, features, chosen model
- [ ] Work scope routes exclusively within github-copilot models; a second, config-driven scope exists
- [ ] Disabling/unloading the extension leaves `defaultModel: kimi-k3` behavior untouched
