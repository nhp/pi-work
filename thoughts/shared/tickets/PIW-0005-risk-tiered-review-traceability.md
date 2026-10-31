# PIW-0005: Risk-tiered review with traceability (I1)

**Status:** In Progress — Phase 1 authorized; stop at its checkpoint
**Priority:** High
**Complexity:** Medium
**Agent Readiness:** HITL — Phase 1 AFK, checkpoint before Phase 2; runtime probes later
**Blocked By:** None for Phase 1; human checkpoint before subsequent phases

## Problem Statement

Review effort does not reflect risk, and reviews are not reliably bound to the actual
committed, staged, and unstaged content. HEAD equality alone misses dirty changes and
unnecessarily invalidates unchanged content after a commit.

## Desired Outcome

I1 reviews a materialized working-tree target with separate scope integrity, completeness,
evidence currency, and index compatibility. Main-session and delegated implementation
remain equivalent. LOW passive documentation avoids reviewer children; operational and
security instructions receive appropriately deeper review.

## User Stories

- As an operator, I want reviews tied to exact content and complete scope so expanded or
  partially staged changes cannot reuse an unrelated approval.
- As an operator, I want verification independent of implementation location, with honest
  evidence and cost boundaries, without replacing the existing router or runtime.

## Acceptance Criteria

- [ ] Capture/check handles B/H/I/T separately, expands scope conservatively, and preserves
  currency after committing exactly reviewed content.
- [ ] Partial staging, modes, symlinks, deletions, renames, and unusual filenames are covered;
  unsupported Git states fail closed without modifying repository state.
- [ ] Risk policy distinguishes passive documentation from operational/security Markdown;
  LOW launches no reviewers.
- [ ] Required verification and reviewer findings bind to a consistent snapshot; installed
  runtime gate behavior is experimentally validated before reliance.
- [ ] Initialization/migration, rollback, and matched cost/quality evaluation follow the plan.
- [ ] At the Phase 1 checkpoint report files/tests/support/complexity/deviations/risks and
  stop for review before Phase 2.

## Vertical Slice

Phase 1: one stdlib CLI captures a checkout and checks source currency and candidate-commit
compatibility, exercised through public-interface fixture tests.

## Out of Scope

Custom extensions/frameworks, forced worker implementation, global configuration/package
changes, routing changes, delta/index-only review composition, global enforcement or
machine-authenticated human approval. No automatic push.

## Open Questions

None for Phase 1. Later runtime probes and architectural checkpoint remain explicit gates.

## References

- Plan: `thoughts/shared/plans/PIW-0005-implementation-plan.md`
- Checklist: `thoughts/shared/plans/PIW-0005-plan-review-checklist.md`
- Research: `thoughts/shared/research/2026-10-31-harness-orchestration-architecture.md`

## Implementation Plan

Follow the linked approved-with-notes architecture. The operator's latest transcript
instruction authorizes setup and Phase 1 only; editable metadata is not approval authority.

## Notes

Preserve the original checkout's unrelated worktree script edit and untracked documents.
Use a separate linked checkout; no global settings or model assignments are changed.

## Documentation Updates

No root CONTEXT.md exists; no new domain glossary required.
