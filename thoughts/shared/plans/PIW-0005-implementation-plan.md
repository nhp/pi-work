---
ticket: PIW-0005
title: "Plan: Risk-Tiered Review with Traceability (Increment I1)"
date: 2026-10-31
status: in-progress
review_status: architecture-approved-with-notes
research: thoughts/shared/research/2026-10-31-harness-orchestration-architecture.md
---

# Plan: Risk-Tiered Review with Traceability (Increment I1)

## Overview

Deliver risk-tiered review for both main-session and delegated-worker implementations,
with content-based traceability across committed and uncommitted changes. Separate
reviewed-content integrity, change-set completeness, evidence currency, and commit
readiness. New relevant paths invalidate approval reuse, even if every previously
reviewed file is unchanged. Keep the incremental I1 approach: prompts, one skill, one
small deterministic CLI, existing pi-subagents gates/reviewers; no new extension,
framework, packages, global configuration, or model-routing changes.

The operator's final architecture review is **Approved with Notes**, accepting the seven
checklist trade-offs. Their subsequent instruction authorizes safe setup and **Phase 1
only**, with a complexity/coverage/deviation checkpoint before Phase 2. This transcript
instruction, not editable metadata, is the authority. Runtime probes remain Phase 3 work.

## References

- **Research:** `thoughts/shared/research/2026-10-31-harness-orchestration-architecture.md`
  (§5 Option A; §7 I1; scenarios S1/S2/S3/S5/S8).
- **Review feedback:** operator's “PIW-0005 — Architecture Plan Review Feedback” in this
  conversation; disposition tracked in `PIW-0005-plan-review-checklist.md`.
- **Ticket:** `thoughts/shared/tickets/PIW-0005-risk-tiered-review-traceability.md`.
- **Cost baseline:** `thoughts/shared/research/2026-10-27-routing-cost-baseline.md`;
  existing offline analysis patterns in `scripts/routing-eval.py`.
- **Installed runtime evidence (read-only inspection, not a successful runtime probe):**
  `~/.pi/agent/npm/node_modules/pi-subagents/docs/tool-reference.md`, especially Execution
  parameters and Acceptance gates; `agents/reviewer.md`.
- **Initialization evidence:** `prompts/init-workflow.md`, Step 3 explicitly copies five
  named shell scripts. It does **not** automatically copy every new skeleton script.

## Approach

Preserve research Option A with a bounded deviation from “prompts only”: one deterministic
snapshot/evidence helper, no hooks or state machine. Use a single Python 3 standard-library
CLI, `project-skeleton/scripts/review-fingerprint.py`, **instead of the previously proposed
shell script**. Byte-safe filenames, strict JSON, argv subprocesses, SHA-256, and `lstat`
are simpler and safer here than shell/YAML parsing. Python 3 and Git are prerequisites;
check them, never install them automatically. This repository already uses Python for
routing evaluation. A JSON review receipt is evidence for one review, not I3 phase state.

The helper observes repository state and wraps verification; it never stages, commits,
resets, cleans, changes configuration, executes receipt-supplied commands, or decides
human approval. Keep risk-rule interpretation and review synthesis in prompts/skills.
Use existing pi-subagents host gates for medium/high review, rather than a second gate
engine. The CLI's verification wrapper only binds command results to snapshot identity.

### Architectural commitments

1. The implementation location does not change the review contract. A main-session writer
   needs no proxy worker. A delegated writer finishes before review starts; any integrated
   result is captured anew in the destination checkout.
2. Git HEAD is provenance, not the freshness predicate. A content-preserving commit after
   review does not invalidate reviewed content or verification unnecessarily.
3. Risk **facts** such as path counts are deterministic; model-applied semantic risk rules
   are not a deterministic classifier. Ambiguity escalates, never silently lowers assurance.
4. Reuse installed reviewer, `gate`/`acceptance.verify`, and `runs.all`; validate installed
   behavior before depending on it. Do not combine `gate` and `acceptance` in one request.
5. Explicitly label mechanical checks versus workflow conventions. No I1 global transition
   or commit enforcement is claimed.
6. Preserve parent router/auto and existing child overrides; omit model overrides on launches.
   The research's reviewer pin is `github-copilot/claude-sonnet-5.5:high`; inspect effective
   routing during evaluation and report drift, without changing it.
7. An LLM-editable `approved: true`, receipt, or review verdict is not authenticated human
   approval. Do not introduce an approval-flag gate. Record actual transcript decisions only.

## Snapshot and Scope Contract

### Supported review target and subsequent commit

I1 reviews the **materialized working-tree target T**: all tracked paths from HEAD/index,
plus non-ignored untracked paths, as they exist on disk at capture. This includes staged
and unstaged edits; it does not conflate them. Capture separate maps for:

- **B:** fixed base commit tree, resolved at capture.
- **H:** HEAD tree and commit ID (provenance).
- **I:** stage-0 index entries (the snapshot a normal Git commit would commit).
- **T:** materialized working-tree entries (what reviewers inspect and local tests run on).

A partially staged path can have three different H/I/T versions. Review findings and test
results concern **T, not I**. Such a review can be current for T while **not commit-ready**.
The subsequent normal commit commits I; only claim it carries the reviewed change when
I equals T over the full relevant repository, including modes and path membership. No
automatic staging, selective subset approval, path-limited commit, `commit -a`, or hook
rewrites are assumed. If I differs, explain the mismatch and require alignment or a new
review; never label staged content reviewed because its on-disk version was reviewed.

I1 does not run tests on an index-only materialization. Requests for index-only assurance
fail closed with an explanation; the user can manually align a checkout and rerun review.
This deliberately avoids building an index-export/isolated-build framework in I1.

### Base and explicit scope

- Default repository-wide review uses `--against main` (a local named ref), resolving its
  tip U and a unique merge-base B with HEAD. If main, HEAD, or a unique merge-base is
  unavailable, stop and request an explicit base; never silently assume an empty diff.
- Explicit `--base <commit>` resolves to an immutable B after validating the revision as
  a commit, without shell interpolation. It does not follow a moving base ref.
- Persist base mode, B, optional watched ref/tip U, object format, scope mode, exclusions,
  and identity-schema version. Rechecking a watched ref that moved invalidates approval
  reuse, even if the old reviewed paths are unchanged; recapture/reassess integration.
  Explicit-base reviews state that target-branch freshness is not being monitored.
- Recompute **the entire repository's relevant target map**, not just old reviewed paths.
  Canonical change set C is the path/mode/blob delta B→T, including deletion tombstones.
  Record B→H, H→I, and I→T deltas separately to explain committed/staged/unstaged layers.
  Those provenance deltas are not the persistent freshness key: they naturally change
  when reviewed content is staged or committed unchanged.
- Ticket IDs and branch names locate context, not a path allowlist. Default approval scope
  is repository-wide. Explicit literal path/directory focus is supported for findings,
  with all outside changes enumerated; it is labeled **focused-only**, not whole-change
  approval. Use no Git pathspec/glob evaluation of user paths. Focus/base/exclusion changes
  require a new capture and cannot widen an old approval.
- I1 does not compose delta approvals. A new relevant path or changed context requires a
  fresh complete review. Later verified delta composition is outside I1.

### Git identity, names, and filesystem states

Capture normalized entries `(path-bytes, Git mode, blob OID)` from Git plumbing, not
human-readable porcelain. Canonical SHA-256 digests bind maps plus B/scope/exclusion/schema
metadata; HEAD ID and the current staging layer are recorded separately. Git object IDs
are repository identity, not signatures or proof of who approved content.

- Read trees with `git ls-tree -rz --full-tree`; index with `git ls-files --stage -z`;
  untracked names with `git ls-files --others --exclude-standard -z`. Use NUL-delimited
  names throughout. Disable rename inference for canonical deltas.
- Hash regular-file raw bytes using `git hash-object --no-filters --stdin` (no object-store
  writes). Tree/index OIDs come directly from their entries. Record mode `100644` or
  `100755` from actual executable bits; honor mode differences even if Git's local
  `core.filemode` would ignore them. Symlinks use mode `120000` and hash the link-target
  bytes obtained without dereferencing. Never traverse directory symlinks.
- Persist paths as base64-encoded raw bytes in strict versioned JSON, sorted by raw path
  bytes. Diagnostics use escaped display names, not lossy line-based records. Spaces,
  tabs, newlines, leading dashes, and non-UTF-8 names round-trip safely; no YAML path parser.
- Deletion is absence in T with an explicit B→T tombstone. Rename is deletion + addition
  (both names covered); no similarity heuristic is needed. Untracked regular files and
  symlinks participate like tracked ones. Ignored tracked paths still participate.
- Reject unmerged entries, intent-to-add entries, sparse/skip-worktree or assume-unchanged
  entries, submodules/gitlinks, special files, unreadable entries, directory-symlink
  traversal, unavailable objects, unsupported clean/smudge/EOL/encoding conversions that
  could make disk and commit bytes differ, or unsupported platform mode/link semantics.
  State a reason and exit as unsupported; never silently omit a path. Support a regular
  full POSIX checkout (including ordinary Git worktrees), initially Linux/macOS.
- Ignored untracked files (e.g. installed dependencies, local environment) and external
  services are not source approval. Record Git version, command/environment context, and
  limits on reproducibility; receipt freshness is not dependency or environment attestation.

### Narrow bookkeeping exclusions

Before capture reserve and enumerate the **exact** output paths for this review under
`thoughts/shared/reviews/`: the current review Markdown, its versioned snapshot JSON,
evidence JSON, verification log, and up to three named reviewer reports. Only those files
are excluded from source identity, to avoid review generation invalidating itself. The
helper validates the generated-name/schema contract; no arbitrary `--exclude`, directory
wildcards, or blanket `thoughts/`/Markdown exclusions. Changing the exclusion list changes
the scope contract and requires recapture.

Excluded files are output-only receipts, never executable instructions, policy, test inputs,
or sources read by the application/verification command. If a project consumes any such
file behaviorally, exclusion is unsupported: relocate the outputs outside the checkout
or stop and report. A symlink at an excluded artifact path is rejected. Do not exclude
plans, tickets, AGENTS files, prompts, skills, `.gitignore`, CI, helper scripts, or policy.
A newly added file next to an excluded receipt remains relevant. Runtime temporary output
is kept outside the checkout. Edit plan/ticket bookkeeping before capture, or accept a
fresh capture afterward; do not hide those edits behind broad exclusions.

### Separate integrity, completeness, evidence, and approval

The CLI reports these independently in JSON:

| Fact | Meaning |
|------|---------|
| `integrity` | Previously reviewed target entries still have the same bytes/modes/presence. |
| `completeness` | Recomputed change set/context contains no uncovered relevant paths or changes; watched base and scope contract still match. |
| `evidence_current` | Required verification receipts and reviewer run bindings name this target/scope, with successful before/after comparisons; missing evidence is unknown, not pass. |
| `commit_ready` | Current I equals reviewed T on all non-excluded entries, with no added/omitted relevant paths; base/scope are still current. |

Source-currency `check` exits **0 only when integrity AND completeness are true**; exit 1
means stale/incomplete, exit 2 means unknown/error/unsupported/legacy. `check --for-commit`
also requires `commit_ready`; it does not execute verification or decide findings. For
example, adding `src/new.ts` can leave integrity true but completeness false and exit 1.
Malformed/missing receipts never count as current. An evidence failure remains a failure
even if source-currency exits 0.

**Overall approval reuse** is a separate prompt-level decision: source currency, required
current passing evidence, sufficient tier review coverage, no unresolved blockers, and
repository-wide scope must all hold. Commit assurance additionally requires commit readiness.
A focused review, integrity-only match, unknown assurance, failed gate, or missing reviewer
is not an approved complete change set. None of these JSON fields authenticates a human.

Committing exactly reviewed content after completion leaves T and B→T unchanged: source
approval/evidence remain current despite H/I provenance movement. A concurrent commit
*during* evidence collection is not permitted (see next section).

## Evidence Consistency and Runtime Reuse

### One quiescent review attempt

1. Finish the writer (main session or worker); no implementation/fix process may share
   the checkout during review. Capture R0 (B/H/I/T and scope metadata) and source diff.
   Give fresh-context reviewers the same captured diff, target/scope digests, criteria,
   security-checklist passages needed for their angles, and actual source locations.
   The installed reviewer has no shell and cannot inspect committed ranges through
   `watchdog_diff`; the parent must supply that diff, not just a branch name.
2. Reviewers return findings tagged with the target/scope digests. Check state immediately
   before launch and after each reviewer and at final synthesis. Reviewers may inspect
   live source only while this quiescence contract holds.
3. Run verification through the helper's `verify` subcommand: compare current state with
   R0, capture a before identity, execute an **explicit trusted argv command** in the
   repository root, capture after identity, write an evidence receipt/log, and return
   nonzero on command failure, timeout, capture failure, or any relevant B/H/I/T/scope
   change. Bracket each command, and the entire attempt. No command is loaded from JSON
   or a review artifact. A test that modifies relevant source makes the evidence invalid,
   even if it exits 0. Failure is never overwritten by a later success.
4. Final capture must agree with R0. Any observed mutation discards all attempt evidence
   and findings as current approval evidence; keep them as history, stop/report, and ask
   for a fresh attempt after the writer is idle. Do not silently retry/fix during review.
5. After completion, ordinary staging or a content-preserving commit is allowed; subsequent
   checks compare T/scope and I compatibility, not obsolete H/I provenance. Recheck immediately
   before a proposed normal commit, and compare resulting HEAD tree to the reviewed target
   afterward. Hooks that change committed content invalidate reviewed-commit assurance.

**Honest limit:** pre/post hashing is not a filesystem lock and cannot prove absence of a
transient change-and-revert between observations. I1 requires exclusive cooperative use
and non-source-mutating verification commands. Known concurrent/ABA mutation, uncertain
ownership, or commands requiring source mutation → stop without current approval. Immutable
execution sandboxes or continuous write enforcement are outside I1; do not claim this plan
provides either. Source currency also does not re-attest changed external test environments.

### Gate contract and required runtime probe (Phase 3, not now)

Installed docs say `gate` is host-run verified acceptance, after child completion; plain
verification can be memoized by tracked workspace state/environment. Typed JSON gates are
**never memoized**. Use a typed gate that invokes the helper's snapshot-bracketed `verify`,
prints one bounded JSON summary on stdout (logs elsewhere), and returns nonzero on failure.
The summary carries target/scope IDs, before/after IDs, command ID/exit, and receipt digest;
keep within the runtime's 12,000-character structured-output bound. Use no competing
`outputSchema`. The helper's machine result concerns verification, not the reviewer's
semantic verdict.

Attach the gate to the medium reviewer or the first high reviewer; run the gate once per
attempt, not once per angle. Use the same cwd, **not** a managed child worktree at HEAD
(which could omit dirty content). Do not add `acceptance.review.required` here and spawn
duplicate reviews; that separate writer-acceptance integration remains I2.

Before relying on this contract, probe the actual installed runtime in a scratch repo:

- [ ] Confirm effective reviewer tools, acceptance inference, explicit typed gate support,
  cwd, execution order, structured output and ledger exit codes.
- [ ] Prove a successful command is executed again on a second identical typed-gate run
  (external invocation marker), not memoized; also exercise untracked-only changes.
- [ ] Failing command → explicit run acceptance rejection, not successful prose evidence.
- [ ] Command that mutates a relevant source file → helper nonzero and runtime rejection.
- [ ] Bad/truncated typed JSON → failure; observe timeout and missing-command diagnostics.
- [ ] Confirm root budget semantics/schema and absence of duplicate independent-review launches.

If a capability/launch/runtime probe fails, **stop and report** run IDs, exact error, cwd,
Git state, and partial artifacts. Do not silently switch models, install/update packages,
change config, use a CLI agent, or try a speculative validator agent. A same-protocol retry
requires an explained correction. If typed gates are unavailable, the documented fallback
is main-session use of the identical `verify` CLI, explicitly labeled
`evidence_origin: host-cli; runtime_gate: unavailable`. Offer this reduced-assurance route
to the human, but do not take it without confirmation. Required medium/high runtime-gated
acceptance remains blocked until the human accepts reduced assurance or the capability is
available. LOW always uses the direct CLI, with zero children. A failed snapshot check is
not a capability fallback case.

## Risk Policy: Measurable Facts, Model-Applied Rules

New `skills/risk-triage/SKILL.md`; load `writing-for-agents` when authoring it. The helper
provides path/mode/change facts, not a semantic classifier. Record facts, matched rules,
uncertainties, model recommendation, and any actual human override separately.

**HIGH if any trigger applies:** auth/session/crypto/secrets/payments/PII; security or
approval policy (including Markdown); migrations/schema; endpoints/access boundaries;
SQL/shell construction; dependencies/lockfiles; CI/deployment; >20 relevant changed paths
or >500 added/deleted text lines; documented high-consumer modules. Binary/unknown blast
radius cannot establish LOW; uncertainty about a HIGH condition escalates to HIGH.
Use `security-checklist` categories as review lenses, not “any generic error handling or
output implies HIGH.” Security impact is assessed explicitly and recorded.

**At least MEDIUM:** behavior-affecting instructions, including `AGENTS.md`,
`AGENTS.override.md`, `CLAUDE.md`, `prompts/*.md`, `skills/**/SKILL.md`, policy files,
and executable workflow documentation. Security/approval-policy edits within these are
HIGH. Instruction-bearing snippets, doctests, generated inputs, test-runner/config changes,
and executable comments are not passive docs.

**LOW only if all hold:** ≤3 changed paths, no HIGH/MEDIUM minimum trigger, confirmed
passive prose/typos/comments only, no runtime/tool/policy/test execution effect, no unresolved
uncertainty. Test-only executable additions default MEDIUM. Extension `.md` alone never
establishes LOW. Everything else defaults MEDIUM. No reviewer children for LOW; state
“independent semantic review not performed” rather than imply one occurred.

Model application and human overrides are prompt conventions, not machine enforcement.
A downward override records the human's actual instruction, reason, and reduced assurance;
it cannot bypass snapshot mismatches or create missing gate evidence. No LLM-authored
flag can manufacture that instruction.

## Review Depth, Commands, and Provisional Budgets

| Tier | Reviewer work | Verification |
|------|---------------|--------------|
| LOW | None; 0 child tokens | Snapshot-bracketed CLI commands in main session. |
| MEDIUM | One fresh-context builtin `reviewer` | Typed host gate on that run after probe. |
| HIGH | Two reviewers: correctness/regressions and security/policy (or highest-risk second angle); third only with stated architectural/test rationale | One typed host gate, shared snapshot binding across all findings. |

Use `runs.all` for independent high-tier angles, at most three; no fix/review loop in I1.
Any BLOCK vs OK disagreement, missing output, or timeout means no synthesized approval;
present evidence and request human direction, without automatically launching fixes.

**Command selection:** read project AGENTS, plan acceptance criteria, CI, and actual local
scripts/manifests. Select existing non-mutating test, lint-check, typecheck/build commands
covering the change (not format-fix/install/migrate/deploy commands). Before launch record
exact argv, cwd, rationale, timeout, applicability and any omissions; treat project commands
as trusted execution requiring inspection, not safe merely because they are in a file.
Multiple commands are sequential inside the verification wrapper, each with a receipt;
stop on first failure. The runtime gate shell string contains only safely quoted, approved
helper/argv arguments, never interpolated ticket/path/receipt contents. No eval/shell=True.
If commands cannot be identified or required dependencies are missing, stop/report rather
than guess, install, or claim tests passed. Passive-doc projects may record tests/build as
N/A with a specific rationale, but must run their applicable local docs checks or explicit
manual validation; N/A is never recorded as a successful test command.

**Provisional limits (measure and revise with human sign-off):**
- MEDIUM root `usageBudget.tokens`: soft 25,000 / hard 40,000.
- HIGH workflow root: soft 60,000 / hard 100,000 total reported tokens, not per reviewer.
- Read-only reviewer `toolBudget`: soft 50 / hard 80, blocking read/grep/find/ls after hard;
  reviewer timeout 10 minutes, high workflow outer timeout 20 minutes.
- Verification default timeout 5 minutes per command; project-required increases recorded
  before launch; no surprise unlimited run. Budget/tool exhaustion yielding incomplete
  findings cannot result in approval. No budget changes to implementation workers.

**Actual `usageBudget` semantics:** root-only accumulated **reported** usage; soft is
status-only. Hard prevents **later child launches after reconciliation**; it makes no
reservations, stops no already-running children, and is not an in-flight request/token/
dollar ceiling. Parallel launch can overshoot. Fanout/tool/time constraints complement
it but do not guarantee exact spend. Do not set invented per-child usage caps. Record
provider billing separately from runtime list-cost; omit a runtime dollar cap until its
pricing correspondence is measured.

## Artifacts and Enforcement Boundaries

Keep human-readable `thoughts/shared/reviews/<TICKET>-review.md` (date/safe slug for other
scopes), plus the strict versioned `.snapshot.json` receipt and named evidence/log/report
files described above. JSON is parsed as data with bounded schema validation, not YAML
or executable configuration. Review Markdown frontmatter references receipt path/digest,
target/scope IDs, B, informational reviewed HEAD, risk tier/rules, semantic verdict,
assurance (`runtime-gated`, `host-cli`, `reduced`, `unavailable`), run IDs and superseded
review. Preserve Summary / Issues / Completeness / What's Good; add separate source
integrity, scope completeness, evidence currency, commit readiness, and limitations.
Never let editable frontmatter override failed mechanical checks or ledger results.

| Mechanical when invoked | Not machine-enforced by I1 |
|-------------------------|----------------------------|
| CLI map/digest/check/verify exits and pre/post mismatch rejection | Calling the CLI or obeying it before commit |
| Runtime explicit gate failure and structured-output validation, after probe | Risk rule interpretation, tier/reviewer selection, finding synthesis |
| Runtime tool allowlist limits available reviewer tools | `acceptanceRole: read-only` is inference metadata, **not** a tool/sandbox boundary |
| Runtime reported-usage launch restrictions and configured tool/time limits | A strict in-flight token/cost cap, exclusive filesystem ownership |
| Index/target equality check | Human approval authentication, global workflow/commit/merge enforcement |

LOW direct CLI exits are observable host execution, not pi-subagents `verified` ledger
status. Receipts and runtime references are audit evidence, not tamper-proof signatures;
copy needed summaries locally because `/tmp` runtime artifacts may expire.

## Pre-Implementation Setup (Only After Final Approval)

- [ ] Verify ticket number availability; create the corresponding ticket from this plan.
- [ ] Preserve the existing dirty `project-skeleton/scripts/worktree.sh` and untracked
  research; no automatic checkout/stash/reset or opportunistic commits. Human selects a
  safe clean branch/worktree setup first. If a worktree is used, follow repository rules
  for committing approved ticket/research/plan on main before creation; none of that is
  authorized in this revision session.
- [ ] Intended branch: `feature/PIW-0005/risk-tiered-review-traceability` (no acronym set).
- [ ] Confirm Git/Python prerequisites and supported checkout; no install/config changes.

## Phases

Tests accompany every implementation slice: red → smallest passing change → repeat →
refactor after green. All work below is prospective, with unchecked implementation boxes.
Commit each verified logical step only once implementation is separately authorized.

### Phase 1: Snapshot currency and staged-commit compatibility

**Goal:** Replace old working-tree-only fingerprints with the precise contract above.
**Agent Mode:** AFK
**Blocked By:** Final approval and safe Pre-Implementation Setup.
**Vertical Slice:** Capture a real checkout, check source currency and commit readiness,
and explain stale/incomplete/unsupported states through the public CLI.

**Changes:**
- [ ] New `project-skeleton/scripts/review-fingerprint.py`: `capture`, `check`, and
  `check --for-commit`; strict JSON schema v1, NUL plumbing, exact exclusions, byte-safe
  identities/diagnostics; no mutation of the real index/config/working source.
- [ ] New `project-skeleton/scripts/tests/test_review_fingerprint.py`: standard-library
  unittest fixture repos; no external test dependencies.

**Behavior Tests:**
- [ ] H=A, I=B, T=C partially staged file: review targets C; commit check rejects B;
  manually align I=C → ready; capture/check never changes staging.
- [ ] Committed-only, staged-only, unstaged-only, untracked-only changes all participate;
  undo/canceling layer changes do not misidentify the candidate commit as T.
- [ ] New relevant path leaves integrity true but completeness false and nonzero exit;
  same applies to a newly tracked path previously ignored and a new neighboring receipt file.
- [ ] Normal commit of exactly reviewed T keeps currency/evidence target stable despite HEAD
  movement; changed committed content stales it. Partial/subset commits cannot borrow approval.
- [ ] Renames (both names), deletions, executable-bit-only changes, link-target changes,
  untracked links, and file↔symlink changes affect identity; links are never followed.
- [ ] Whitespace, tabs, newline, leading-dash and non-UTF-8 filenames round-trip without
  splitting paths, shell injection, or lossy comparisons.
- [ ] Creating/updating only reserved receipt files preserves source currency; changing
  instructions/plans/tickets/helper code or any nonreserved file does not.
- [ ] Watched base-ref movement, changed explicit base/focus/exclusions/schema, missing
  base/HEAD and ambiguous merge-base fail closed; focused findings cannot claim full scope.
- [ ] Unsupported states above, legacy/malformed/missing receipt, boundary traversal or
  symlinked artifact paths produce explicit exit 2, never a silent empty scope/pass.

**Success Criteria (Automated):**
- [ ] Full fixture suite passes through the public CLI; before/after status/index snapshots
  prove observation does not change source/index/config. Git/Python version logged.
- [ ] No third-party imports; style/syntax checks applicable to repository Python pass;
  no project build exists for this helper (N/A, not fabricated).

```bash
python3 -m unittest discover -s project-skeleton/scripts/tests -p 'test_review_fingerprint.py'
```

**Success Criteria (Manual):**
- [ ] Inspect safe scratch-repo diagnostics for partial staging, new paths and base movement.
- [ ] Confirm unsupported-state messages explain recovery without destructive advice.

**Commit after this phase passes verification (during authorized implementation only).**

### Phase 2: Risk policy and zero-child LOW review

**Goal:** Ship a usable passive-doc review path and conservative operational-instruction rules.
**Agent Mode:** AFK
**Blocked By:** Phase 1.
**Vertical Slice:** LOW passive-doc change receives a scoped receipt with no independent
reviewer; operational/security-policy Markdown cannot take that shortcut.

**Changes:**
- [ ] New `skills/risk-triage/SKILL.md`: rules, measurable facts vs semantic interpretation,
  Markdown distinction, escalation, overrides, security-checklist references.
- [ ] Update `prompts/review.md`: capture/check and LOW path; clearly label independent
  review absent and failing/unknown verification; medium/high integration follows Phase 3.
- [ ] Extend fixture tests as needed to cover passive documentation versus operational
  path facts (do not claim path tests prove semantic risk interpretation).

**Behavior Tests:**
- [ ] Scratch prompt scenarios: passive typo ≤3 paths → LOW, zero reviewer launches;
  utility/test-only code → MEDIUM; AGENTS/prompt/skill operational edits ≥MEDIUM;
  security/approval instructions → HIGH; ambiguous executable docs escalate.
- [ ] Run on real representative historical diffs; record rule reasons and overrides.
- [ ] Reusing review after a new path is added produces incomplete/stale, not approval.

**Success Criteria (Automated):**
- [ ] Phase 1 CLI suite passes; artifact schema/round-trip tests pass.
- [ ] Skill/frontmatter validation is ancillary, not substituted for behavior evidence.

**Success Criteria (Manual):**
- [ ] Annotated scenario outcomes demonstrate no Markdown-only LOW bypass and zero LOW
  children. Semantic prompt evaluation is manual, not described as deterministic unit tests.

**Commit after this phase passes verification.**

### Phase 3: Snapshot-bound medium/high review and runtime probe

**Goal:** Gate evidence and independent findings refer to the same quiescent target.
**Agent Mode:** HITL — runtime probe observed before trusting integration.
**Blocked By:** Phases 1–2; explicit permission for scratch runtime/model calls.
**Vertical Slice:** One main-session implementation is reviewed independently with a
host-executed gate; the identical path works for an already completed delegated worker.

**Changes:**
- [ ] Extend `project-skeleton/scripts/review-fingerprint.py` with `verify`, argv handling,
  before/after state comparison, timeout/failure receipts, bounded typed JSON output/logs.
- [ ] Extend `project-skeleton/scripts/tests/test_review_fingerprint.py` with verification
  mutation/failure/timeout tests through the CLI.
- [ ] Update `prompts/review.md` with medium/high launch recipes, budgets, supplied diff,
  final comparison, command selection, evidence bindings, failure and human-escalation rules.
  Replace duplicated security rules with referenced checklist content supplied to reviewers.
- [ ] New `thoughts/shared/reviews/.gitkeep` if still needed in this repo.
- [ ] Run and record the complete runtime probe checklist above, including installed version
  and actual tool capabilities, in the eventual evaluation report (do not add a new agent).

**Behavior Tests:**
- [ ] Direct CLI: success + unchanged state gives bound evidence; nonzero exit, timeout,
  malformed input, persistent relevant mutation, index staging or HEAD commit during execution
  never give valid evidence; invalid attempt remains invalid after later source restoration.
- [ ] Real typed gate success/failure, rerun/no-memoization, untracked mutation, bad JSON,
  cwd/order/ledger tests pass. Plain-gate cache semantics are not assumed safe.
- [ ] Reviewer findings missing/mismatching target IDs, mutation during reviewer execution,
  or final state mismatch → no synthesized approval.
- [ ] MEDIUM one reviewer; HIGH two distinct angles, optional justified third, gate once;
  no duplicate automatic acceptance reviewers. BLOCK/OK disagreement pauses without fixes.
- [ ] Deliberately unavailable capability → exact stop/report and proposed reduced route,
  no silent fallback, installs, config/model changes, or shell-agent switch.

**Success Criteria (Automated):**
- [ ] Full CLI suite passes, including deterministic gate-mutation fixtures.
- [ ] Runtime probe ledger and wrapper receipts agree on exit, cwd and target identity;
  repeated typed gates prove fresh command execution.

**Success Criteria (Manual):**
- [ ] Inspect probe output and enforcement wording; authorize or reject any reduced-assurance
  alternative explicitly. Failure blocks this phase, not a speculative validator fallback.
- [ ] A completed worker and a main-session writer get the same review contract; no proxy
  implementation worker is needed for the main-session case.

**Commit after this phase passes verification.**

### Phase 4: Commit-time advice and real project initialization

**Goal:** Expose index mismatch/staleness at commit time and actually distribute the helper.
**Agent Mode:** AFK
**Blocked By:** Phase 3.
**Vertical Slice:** A new or migrated project can invoke the helper, and its commit workflow
cannot truthfully describe unreviewed index content as reviewed.

**Changes:**
- [ ] Update `prompts/commit.md`: invoke `check --for-commit` for applicable receipts;
  separately inspect current required evidence/semantic verdict; explain partial staging,
  expanded scope, unsupported/legacy, base movement and reduced assurance. This is prompt
  advice to stop/ask or re-review, **not a Git hook or machine-enforced commit prohibition**.
  Warn if an existing approved review cannot be carried; never silently call it valid.
  Include postcommit tree comparison and hook-mutation caveat; no commit-mode rewriting.
- [ ] Update `prompts/init-workflow.md`, Step 3 **explicit copy list** and summary, to install
  `review-fingerprint.py`, check Python/Git, and smoke-test it. No global-config changes.
- [ ] Extend `project-skeleton/scripts/tests/test_review_fingerprint.py` with non-destructive
  fresh-project/migration smoke tests and commit/hook-result checks.

**Behavior Tests:**
- [ ] Execute the documented copy/setup sequence in a fresh scratch project; invoke the
  installed helper to capture/check. Confirm it is not merely present in the skeleton.
- [ ] Repeat migration when destination helper exists → compare and ask, never overwrite
  silently; unrelated scripts/source/settings preserved.
- [ ] Commit drill: partial staging/new relevant file → explicit no-current-reviewed-commit
  advice; aligned index → ready; unchanged-content commit → still current; hook-changed
  committed content → no reviewed-commit assurance.
- [ ] Missing helper/Python/legacy receipt → clearly reduced/unavailable assurance, never a
  fresh complete approval. Existing projects may still receive advisory findings.

**Success Criteria (Automated):**
- [ ] Entire CLI suite and installed-helper fixture smoke tests pass; no grep-only acceptance.

**Success Criteria (Manual):**
- [ ] Exercise actual `/init-workflow` in scratch with optional credential/config steps
  declined; verify copy and smoke-test, no unrelated overwrite/global configuration change.
- [ ] User confirms advisory wording distinguishes source review, staged candidate and
  actual committed snapshot; I1 does not falsely claim global enforcement.

**Commit after this phase passes verification.**

### Phase 5: End-to-end architecture scenarios and cost evaluation

**Goal:** Establish measurable assurance and economics before marking I1 complete.
**Agent Mode:** HITL
**Blocked By:** Phase 4.
**Vertical Slice:** Representative end-to-end runs plus edge fixtures demonstrate the whole
review lifecycle, not just the existence of Markdown sections.

**Changes:**
- [ ] New `thoughts/shared/research/YYYY-MM-DD-i1-review-eval.md` (actual run date): scenario
  receipts/results, installed runtime versions, commands, assurance labels, tokens/cost/time,
  routing observations and residual limits. Load `research-document` when authoring it.
- [ ] Extend the existing CLI fixture tests when a scenario exposes a missing regression.

**Behavior Tests / Evaluation Matrix:**
- [ ] S1: passive-doc LOW, 0 child runs/tokens; operating/approval-policy Markdown gets
  MEDIUM/HIGH respectively. Confirm no invented independent review claim on LOW.
- [ ] S2-M: main-session utility implementation → exactly one MEDIUM reviewer plus passing
  snapshot-bound verification. S2-W: equivalent completed-worker implementation → same
  verification/approval semantics; no additional proxy worker.
- [ ] S3: HIGH endpoint/security change → 2–3 distinct reviewer angles, gate once, required
  evidence present and no approval from self-report alone.
- [ ] S5a: partially staged file → target review may complete but commit readiness false;
  aligning index to reviewed T then committing unchanged T preserves currency.
- [ ] S5b: add new relevant path after review → integrity true, completeness false,
  overall approval not reusable; fresh complete review required.
- [ ] S5c: rename, deletion, executable-bit-only and symlink-target changes each invalidate
  old scope/content as appropriate (automated fixtures plus one end-to-end combined drill).
- [ ] S5d: generated review artifacts do not self-invalidate; new nonreserved artifact,
  plan/policy changes, and watched base movement do invalidate reuse.
- [ ] S5e: mutate relevant source during gate (persistent fixture) → failing wrapper and
  rejected runtime evidence; no current approval even if tests exited 0. Record the known
  transient/ABA limit rather than claiming full concurrency enforcement.
- [ ] S8: concrete reviewer disagreement → both findings shown, human decision requested,
  no fix pass. Use a seeded defect and recorded angle outputs, not fabricated findings.
- [ ] Migration: actual init installs helper; missing-helper project explicitly reports
  reduced assurance, cannot reuse a legacy artifact as current approved verification.

**Success Criteria (Automated):**
- [ ] All CLI fixtures pass; collected source-currency/evidence facts satisfy the matrix.
  No stale/incomplete/mutated fixture yields reusable approval in observed workflow runs.
- [ ] A failed/missing required gate always prevents a claimed runtime-gated success.

**Success Criteria (Manual):**
- [ ] User compares MEDIUM/HIGH finding quality with the previous single-reviewer workflow;
  weak or incomplete findings do not pass merely because budgets/counts match.
- [ ] Approve measured cost/quality trade-offs and residual prompt/concurrency limitations,
  or revise the policy and rerun affected cases before calling I1 complete.

**Commit after this phase passes verification.**

## Cost and Token Evaluation Criteria

Measure **cost per correctly completed review**, not per token. Use equivalent scratch
changes/commands/context under old and new flows, at least three runs per tier; use medians,
record variation/sample size, and label conclusions provisional. Historical routing baseline
provides pricing/method context, not an apples-to-apples review-cost control by itself.

Record parent and child input/output/reasoning tokens where reported, cache-read/write,
actual physical models/thinking, reviewer count/angles, verification time, wall time, retry/
truncation/escalation and accepted findings. Use `/subagent-cost`, run/session records, and
read-only router logs. Distinguish provider billing from runtime list-cost; absent reliable
billing is `unknown` (tokens still reported), not zero. Include worker implementation cost
separately from review overhead when comparing main versus delegated implementations.

Adoption criteria: LOW = zero child tokens and median wall time ≤ equivalent main-only
baseline +10% (report script startup overhead; do not weaken correctness to meet it).
MEDIUM = one reviewer and median total token/cost overhead ≤20% versus matched old
single-reviewer reviews; explain and seek approval for overruns. HIGH = 2 reviewers by
default, never >3 per attempt, median child tokens/cost ≤3× matched one-reviewer baseline;
extra cost must produce justified coverage with acceptable quality. Record budget overshoot
explicitly: root launch limits cannot guarantee these measurement thresholds. Failed targets
require a reviewed budget/policy adjustment, not silent model down-routing or missing checks.

## Migration Compatibility

New prompts/skills ship through existing package discovery; helper does not. Update the
explicit init list as Phase 4 requires. Existing projects opt into copying the helper after
comparing any existing destination file, preserving it or backing it up with human approval.
No overwrite/install/config edits without permission. Document Git/Python prerequisites.

Missing helper, unsupported checkout or missing receipt → advisory findings may still be
provided, prominently labeled **reduced/unavailable traceability; overall approval unknown**.
Do not silently produce a normal Approved artifact. Required gated workflows stop as above;
legacy files remain history and need a full fresh capture/review, not automatic conversion.
There is no phase-state migration, watcher, mission schedule, approval flag, or extension.

## Rollback

During future authorized implementation, keep phases atomic. Revert verified phase commits
in reverse dependency order; preserve historical review/JSON/evidence artifacts with their
schema/limitations, never rewrite them into approval. Restore old prompts/skill routing.
For migrated projects remove only the newly installed helper if unchanged, or restore their
backup with human confirmation; never delete a locally customized file. Do not remove unrelated
source, research, logs or worktrees. No global runtime state/configuration needs rollback.
Reverting the prompt policy abandons new assurance; it does not retroactively validate stale
reviews. No commits or rollback commands are to be executed during this plan revision.

## Out of Scope

- Mandatory worker delegation, writer acceptance orchestration, review/fix loops (I2).
- Phase-state sidecars, workflow transition/commit enforcement, authenticated human approval
  mechanism (I3 or a later explicit design). No editable flag is a substitute.
- Watchdog, mission/schedule adoption, global configuration/dead-override cleanup (I4).
- Delta-approval composition, index-only isolated builds, arbitrary subset-commit assurance,
  repository locking/continuous mutation monitoring, external/environment attestations.
- New extensions, frameworks, agents, model overrides, packages, or router modifications.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| New paths hidden by old path-only hash | Incorrect approval reuse | Recompute full relevant map and B→T delta; integrity alone never suffices. |
| Partial staging commits unreviewed bytes | False commit assurance | Distinct H/I/T, index equality and postcommit comparison; no auto-stage. |
| Operational Markdown treated as passive | Review/security bypass | Operational minimum MEDIUM; approval/security policy HIGH regardless of extension. |
| Concurrent/ABA mutation | Mixed-snapshot evidence | Exclusive cooperative attempt, bracket checks, discard known mutation; disclose non-locking limitation. |
| Gate memoization misses dirty changes | Stale tests | Typed never-memoized gate + actual runtime probe + own full snapshot brackets. |
| Artifact exclusions hide behavior | Scope blind spot | Finite validated output paths only, no broad exclusions; behaviorally consumed artifacts unsupported. |
| Unsupported Git/filesystem features | Silent identity loss | Fail closed, explicit reason; no conversions/sparse/submodules in I1. |
| Model ignores conventions | Process bypass | State enforcement boundary honestly, evaluation detects failures; no invented global gate. |
| Budget overshoot/poor findings | Quota use without value | Root semantics disclosed, bounded fanout/tools/time, paired cost/quality evaluation. |
| Helper copied incompletely | Absent assurance | Explicit init-list update, actual init drill and installed-helper smoke tests. |
| Commands/paths are untrusted | Injection or unintended execution | Strict JSON, path containment/no-follow, argv subprocesses, inspected commands, no receipt execution or package install. |

## Open Decisions and Trade-offs for Final Architectural Approval

No unspecified implementation choice is deferred as an implicit approval. Proposed choices
are explicit; the human must accept or revise them before implementation begins:

1. **Support boundary:** working-tree review plus index equality; no index-only builds or
   subset/delta approval composition in I1. Partial staging is supported diagnostically,
   not as approval of a different staged version.
2. **Conservative scope:** repository-wide identity, pinned base/watch-ref policy, narrow
   output exclusions, and full re-review on relevant expansion. This can invalidate review
   for disjoint changes but prevents accidental whole-change approval reuse.
3. **Helper trade-off:** one Python stdlib CLI + JSON receipt replaces the shell/YAML idea;
   adds a Python prerequisite and deliberately rejects advanced checkout/conversion states.
4. **Concurrency:** cooperative quiescence and pre/post checks, not a lock/immutable sandbox;
   transient unobserved mutation remains a documented limit. Stronger guarantees need later scope.
5. **Reduced assurance:** unavailable capabilities stop required medium/high gated approval;
   main-session CLI fallback only after explicit human acceptance of reduced assurance.
6. **Economics:** provisional root/tool/time budgets and paired evaluation thresholds above;
   hard spend guarantees are not claimed. Revise from measurement, preserving model routing.

The installed-runtime probe is a future HITL implementation prerequisite, **not completed
by documentation inspection**. Architecture approved with notes; setup and Phase 1 are
authorized by the operator's transcript instruction. Stop at its checkpoint before Phase 2.
