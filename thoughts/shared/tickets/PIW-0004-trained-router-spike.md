# PIW-0004: Trained-router spike (POSTPONED)

**Status:** Postponed — created for the record; not scheduled. Revisit once PIW-0003 has evaluated a meaningful corpus
**Priority:** Low
**Complexity:** Medium
**Agent Readiness:** HITL — research spike; results need human interpretation before any adoption
**Blocked By:** PIW-0003 (needs the evaluation harness and accumulated routing logs)

## What to build

A research spike toward a *trained* router for our agentic coding workload, replacing the hand-tuned heuristic/classifier policies once enough decision-log data exists.

Approach, informed by the literature review:

- **Baseline:** a RouteLLM-style classifier (matrix-factorization or BERT-class) trained on our own router decision logs — labels derived from which tier actually completed the task (test gate passed, no escalation), not from chat-arena preferences
- **Features:** task/session text embeddings, session metadata, and Triage-style code-health signals of the touched files (complexity, coupling, coverage) as routing features — the SE-specific signal generic routers lack
- **Evaluation:** the PIW-0003 harness; adoption gate is beating the heuristic policy on cost per completed task, not on benchmark accuracy

Explicitly out of scope for the spike: serving infrastructure (the router stays a pi extension), and routing to non-Copilot providers in the work scope.

## Acceptance criteria

- [ ] Trained classifier beats the PIW-0001 heuristic on cost per completed task on held-out sessions, per the PIW-0003 harness
- [ ] Report in `thoughts/shared/research/` covering data size, feature importance (which signals actually predict tier), and failure modes
- [ ] Written go/no-go recommendation for replacing the heuristic in `router/auto`
