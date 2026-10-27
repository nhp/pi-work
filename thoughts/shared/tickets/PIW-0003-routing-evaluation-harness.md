# PIW-0003: Routing evaluation harness (cost per completed task)

**Status:** In Review — implemented in `scripts/routing-eval.py` on `feature/PIW-0003/routing-evaluation-harness`; baseline report at `thoughts/shared/research/2026-10-27-routing-cost-baseline.md`
**Priority:** Medium
**Complexity:** Medium
**Agent Readiness:** AFK — analysis tooling with objectively checkable output
**Blocked By:** PIW-0001 (needs router decision logs produced by real usage)

## What to build

An offline evaluation harness that answers: **does routing actually save money on completed work?** The research is unambiguous that cost per token is the wrong metric (weak models inflate turn counts) — the unit of account is *cost per completed task*.

The harness parses pi session transcripts (which record the dispatched physical model and usage per assistant message) plus the router's JSONL decision log, and:

- Replays sessions under alternative routing policies (all-kimi-k3 baseline, heuristic policy, classifier policy) using the recorded usage
- Prices every replay with the GitHub Copilot usage-based rate table (Kimi K3 at $3.00/$0.30/$15.00 etc.), not pi's list-cost equivalents alone
- Reports cost per completed task, turn count, escalation rate, and cache-read share per policy, broken down by project and tier
- Flags sessions where a cheaper policy would likely have failed (escalation cascades, failing test gates in the transcript) as the "err above the diagonal" guardrail

## Acceptance criteria

- [ ] Replays at least the all-K3 baseline and the active router policy over the same session corpus
- [ ] Reports cost per completed task (not per token) with Copilot usage-based pricing
- [ ] Breakdown by project and by tier; escalation and cache-read shares included
- [ ] Runs fully offline against exported session data; no provider calls
- [ ] Output is a repeatable report (markdown) committed under `thoughts/shared/research/`
