# PIW-0005 — Architecture Plan Review Checklist

**Plan:** [PIW-0005 implementation plan](PIW-0005-implementation-plan.md)
**Last human outcome:** Approved with Notes (final architecture review in transcript).
**Revision status:** All seven checklist trade-offs accepted; setup and Phase 1 authorized,
with a mandatory checkpoint before Phase 2.

Checked disposition items mean **addressed in the revised specification**, not implemented,
runtime-probed, tested, or approved by the human. Implementation/evaluation boxes in the
plan remain unchecked. This document is not an enforceable approval record.

## Feedback Disposition

### P0 — Review scope completeness

- [x] Separate reviewed-content `integrity`, change-set `completeness`, `evidence_current`,
  and `commit_ready`; overall approval reuse is a separate conjunction, not integrity alone.
- [x] Recompute the full relevant repository map; new paths invalidate completeness even
  if previously reviewed paths are unchanged. No exit-0 “informational expansion.”
- [x] Full re-review on relevant expansion; delta-approval composition deliberately deferred.
- [x] Finite exact review-output exclusions, fixed before capture; no blanket thoughts,
  Markdown, plan/ticket, or operational-instruction exclusions. Neighboring new files count.
- [x] Behaviorally consumed output artifacts cannot be excluded; stop or relocate outputs.

**Plan sections:** Snapshot and Scope Contract → Base and explicit scope; Narrow bookkeeping
exclusions; Separate integrity, completeness, evidence, and approval.

### P0 — Git content identity

- [x] Define B/H/I/T separately; reviewed target is materialized working-tree T, while a
  normal commit writes index I. Partial staging cannot borrow T's commit assurance.
- [x] Index must match the reviewed target across relevant paths/modes before commit assurance;
  postcommit tree check detects content-changing hooks. No automatic staging or subset commits.
- [x] Content-preserving stage/commit after completed review preserves target currency;
  HEAD/provenance movement alone is not staleness.
- [x] NUL-delimited Git plumbing, tree/index OIDs, mode-aware raw-byte working-tree identity.
- [x] Deletions, rename-as-delete/add, executable bits, no-follow symlinks, untracked files.
- [x] Raw-byte/base64 JSON paths round-trip whitespace, newlines, leading dashes and non-UTF-8.
- [x] Fixed base versus watched ref movement, literal focus scope, and limits on whole-change
  approval defined. Missing/ambiguous bases never silently yield an empty committed scope.
- [x] Unsupported index/checkout/conversion/platform states fail closed with explicit reasons.

**Plan sections:** Snapshot and Scope Contract; Phase 1 fixture cases.

### P1 — Behavior-affecting Markdown

- [x] Passive documentation distinguished from operational instructions, regardless of extension.
- [x] AGENTS, prompts, skills, policy and executable workflow documentation minimum MEDIUM;
  security/approval policy HIGH. Executable test-only additions default MEDIUM.
- [x] Uncertain security impact escalates; generic checklist categories are lenses, not an
  indiscriminate HIGH trigger for every error/output change.

**Plan sections:** Risk Policy; Phase 2; Phase 5 S1.

### P1 — Evidence consistency

- [x] All findings and gate receipts bind to one target/scope identity; parent supplies exact
  captured diff because the builtin reviewer cannot inspect committed ranges through its tools.
- [x] Before/after identity around each command, reviewers and the complete attempt; observed
  mutation discards current evidence, even when the command exits 0.
- [x] Typed gate avoids plain-gate memoization; actual installed-runtime probe is mandatory
  before integration and explicitly **not yet run**.
- [x] Probe covers execution order/cwd, success/failure, untracked changes, re-execution,
  mutation, malformed output, timeout, budget schema, and duplicate-review absence.
- [x] Capability failure stops/reports; same CLI fallback requires explicit human consent and
  reduced-assurance labeling. No speculative validator agent or protocol/model switch.
- [x] Exclusive cooperative ownership is required; pre/post hashing is not a lock and cannot
  prove absence of transient change-and-revert. Stronger isolation is an explicit trade-off.

**Plan sections:** Evidence Consistency and Runtime Reuse; Enforcement Boundaries; Phase 3.

### P1 — Risk terminology and budgets

- [x] Deterministic facts/CLI checks distinguished from model-applied semantic risk rules.
- [x] `acceptanceRole` distinguished from tool access restrictions and OS isolation.
- [x] Root-only `usageBudget` semantics corrected: accumulated reported usage; soft status;
  hard restricts later launches after reconciliation, not in-flight work or exact spend.
- [x] Provisional medium/high root token budgets, reviewer tool/time limits, bounded fanout,
  and verification timeout specified; no new worker budgets or model overrides.
- [x] Command-selection process, N/A rationale, missing dependency behavior, and safe argv
  execution defined; no automatic installations or commands sourced from receipts.

**Plan sections:** Risk Policy; Review Depth, Commands, and Provisional Budgets;
Cost and Token Evaluation Criteria.

### P1 — Plan and evaluation updates

- [x] Phase 1 covers partial staging, expanded scope, unchanged commits, modes/links/renames/
  deletions, filenames, exclusions, bases and unsupported states through CLI behavior tests.
- [x] Phase 3 includes command-mutation evidence fixtures plus real runtime probe cases.
- [x] Phase 5 explicitly includes main-session and completed-worker implementations.
- [x] Behavior-driven fixtures/scenarios replace grep-only structural acceptance criteria.
- [x] Initialization finding corrected: Step 3 copies an explicit list, so Phase 4 updates
  the list and summary, tests the installed copy, and exercises actual scratch initialization.
- [x] Missing-helper/legacy paths explicitly have reduced or unavailable traceability, not
  normal current approval. Migration preserves destination customizations.
- [x] Cost evaluation uses matched review baselines, reported/billed-cost distinction and
  explicit provisional thresholds; historical routing baseline is context, not sole control.

**Plan sections:** Phases 1–5; Migration Compatibility; Cost and Token Evaluation Criteria.

## Final Architectural Approval Checklist

The operator accepted all seven trade-offs in the final architecture review. Checked items
record that transcript decision; they are not an independently enforceable authorization.

- [x] Accept working-tree review + index equality, without index-only builds, subset-commit
  assurance or delta-approval composition in I1.
- [x] Accept conservative repository-wide currency, watched-base invalidation and narrow
  exact output exclusions (including extra review work for disjoint changes).
- [x] Accept one Python stdlib CLI + versioned JSON receipt in place of the shell/YAML idea,
  with prerequisites and explicit unsupported-state failures.
- [x] Accept cooperative quiescence/pre-post checks and the disclosed transient-mutation
  limit; no immutable sandbox or global workflow enforcement is claimed.
- [x] Accept required-gate stop/report and human-confirmed reduced-assurance fallback policy.
- [x] Accept provisional budgets and cost/quality thresholds subject to measurement, with
  existing parent routing and child model pins unchanged.
- [x] Confirm I1 scope remains bounded: no extension/framework, global configuration edits,
  packages, authenticated approval mechanism, or forced worker implementation.

## Requested Changes / Follow-up Notes

- No additional unresolved finding is asserted as fixed by runtime behavior: all probes,
  tests, migration drills and cost measurements are prospective implementation work.
- Add further architectural feedback here:

## Human Review Outcome

- **Prior decision:** Needs Changes; feedback addressed in the revised plan.
- **Final architecture decision:** Approved with Notes; seven checklist trade-offs accepted.
- **Runtime/local authority:** Operator's next-action instruction authorizes setup and Phase 1 only.
- **Required checkpoint:** Report complexity, tests, support, deviations and risks before Phase 2.

Editing this outcome or an `approved: true` field cannot authenticate human approval or
permit implementation. Preserve the actual transcript decision and repository boundaries.
