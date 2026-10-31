---
title: "Research: Pi Harness Orchestration Architecture Review"
date: 2026-10-31
status: complete
source: "External handoff: Pi Harness Orchestration Architecture Review"
---

# Research: Pi Harness Orchestration Architecture Review

## Context

An external architecture discussion proposed evolving this harness toward (1) independent
risk-based quality verification, (2) reliable workflow persistence and interruption recovery,
and (3) deterministic workflow transitions with enforceable gates. The external analysis
inspected only the public repository surface (README, package manifest, AGENTS.md, central
prompts). This document audits the **actual local repository and the installed runtime**,
validates or corrects the external hypotheses, and proposes the smallest maintainable path.

Deviation from the `research-document` skill template: the commissioning handoff explicitly
requests gap analysis, recommendations, and a roadmap, so this document is prescriptive where
the template is descriptive-only. File references remain `file:line`-precise.

Audit date: 2026-10-31. Audited environment: this machine, user `nhp`.

---

## 1. Current Architecture and Effective Runtime Configuration

### 1.1 Installed versions

| Component | Version | Evidence |
|---|---|---|
| Pi | 1.4.0 | `pi --version` |
| pi-subagents | 0.84.0 | `~/.pi/agent/npm/node_modules/pi-subagents/package.json` |
| pi-mcp-adapter | ^7.0.0 | `~/.pi/agent/npm/package.json` |
| pi-effort | ^0.1.1 | `~/.pi/agent/npm/package.json` |
| pi-web-access | ^0.46.0 | `~/.pi/agent/npm/package.json` |
| nhp-pi-workflow (this repo) | 0.1.0 | `package.json`, installed via `settings.json` packages[0] |

### 1.2 Effective configuration and precedence

`~/.pi/agent/settings.json` (user level; no project `.pi/settings.json` exists in pi-work):

- `defaultProvider: github-copilot`, `defaultModel: auto` → resolves to the **`router/auto`
  virtual model** registered by `extensions/router-auto.ts:353` (`pi.registerVirtualModel`).
  The session's per-turn model is therefore the tier router, not a fixed model.
- `defaultThinkingLevel: high` (acts as user bias inside the router).
- `subagents.defaultModel: github-copilot/gpt-5.3-codex` with `agentOverrides`:
  - locators → `mai-code-1.1-flash:low`; analyzers/pattern-finders → `gemini-3.8-flash:low`
  - `researcher`, `worker`, `delegate` → `gpt-5.3-codex:medium`
  - `reviewer`, `code-reviewer` → `claude-sonnet-5.5:high`
- `extensions: ["-builtin:mcp"]` — builtin MCP disabled; pi-mcp-adapter provides MCP
  (`~/.pi/agent/mcp-adapter.json`: playwright, chrome-devtools, magento2-dev, gitlab, …).
- **No pi-subagents extension config**: `~/.pi/agent/extensions/subagent/config.json` does not
  exist → every pi-subagents default applies (see §2).

Precedence actually in effect (confirmed against `docs/models.md` and `docs/configuration.md`):
per-run override → `agentOverridesByProvider` → `agentOverrides.<name>` → agent frontmatter →
`subagents.defaultModel` → parent session model. Project settings would beat user settings, but
pi-work has no project `.pi/`. `~/.pi/agent/AGENTS.md` is a **symlink to this repo's
`AGENTS.md`**, so global and project instructions are the same file here.

### 1.3 The session router (router/auto)

`extensions/router-auto.ts` (repo) implements PIW-0001/0002:

- Three tiers on github-copilot: C (`mai-code-1.1-flash`/`gemini-3.8-flash`, low),
  M (`gpt-5.3-codex`/`gemini-4-argon`, medium), S (`kimi-k3`/`claude-sonnet-5.5`, high).
- Deterministic heuristic + optional LLM classifier (enabled in the `work` scope covering
  `/home/nhp/Projects/`, 4s timeout, $0.01/classification session ceiling).
- Phase split: S plans and makes the first edit, then flips to M for implementation.
- Escalation: retries bump one tier; test-failure patterns during implementation escalate to S;
  context overflow forces S. Down-routing blocked above ~60% context use.
- Logs every decision to `~/.pi/agent/router-log.jsonl` (active; verified 2026-10-31).

Note: the router applies to the **parent session only**. Subagent models are pinned by
`agentOverrides` and never pass through router/auto. Current branch is
`feature/PIW-0002/llm-classifier-routing-signal` with one uncommitted change
(`project-skeleton/scripts/worktree.sh`, +14/-1, pre-existing).

### 1.4 Repo workflow assets

- Prompts: `prompts/{create-ticket,research,plan,implement,review,commit,discuss,memory,
  handoff,grill-me,grill-with-docs,prototype,improve-codebase-architecture,init-workflow,
  ticket-from-jira}.md`
- Package agents (`agents/*.md`): codebase-locator, codebase-analyzer,
  codebase-pattern-finder, thoughts-locator, thoughts-analyzer — all read-only, no
  `acceptanceRole` frontmatter.
- Extensions: `router-auto.ts`, `ticket-reminder.ts` (post-`git add`/`commit` ticket-status
  reminders via `tool_execution_end`), `peon-ping.ts` (sounds).
- Scripts: `scripts/routing-eval.py` (PIW-0003 evaluation harness),
  `project-skeleton/scripts/{ticket,credentials,worktree,next-ticket,open_tickets}.sh`.
- 15 skills including `tdd`, `security-checklist`, `implementation-plan`, `research-document`.

### 1.5 Runtime health (measured, not assumed)

`subagent({action:"doctor"})` on 2026-10-31: async support available, temp dirs OK, agent
discovery 18 (13 builtin + 5 package from nhp-pi-workflow), skill discovery 19, spawn budget
64/run (default), intercom bridge active. `subagent({action:"list"})` confirms the executable
registry. Historical usage (`~/.pi/agent/run-history.jsonl`) shows codebase-analyzer,
thoughts-locator, reviewer, researcher, and a `code-reviewer` (see §4.2) actually ran.
`~/.pi/agent/missions/index/` holds ~20 mission records across three projects (solvis,
pi-work, 360-healthcheck) — auto-created mission wrappers are being generated passively;
no goal missions or schedules exist.

---

## 2. Capability Inventory

Legend: **Used** = configured and exercised. **Available** = installed, off/unused by current
config. **Partial** = exists but with meaningful holes. **Missing** = not present.
**Unknown** = requires an experiment.

### 2.1 Subagent orchestration

| Capability | Status | Evidence |
|---|---|---|
| Single-child delegation | Used | run-history.jsonl; prompts/research.md |
| Per-agent model/thinking routing | Used | settings.json `agentOverrides` |
| Session-level cost routing (router/auto) | Used | router-log.jsonl; router-auto.ts |
| Parallel subagents | Available | `runs.all`, `tasks`, named `parallel` resource; `/parallel-review`, `/parallel-research` prompts (pi-subagents) |
| Agent chaining | Available | workflow scripts (sequential `runs.run`); `chain` only exists if `workflow-scripts` disabled (it is not) |
| Background execution | Used (default) | `asyncByDefault`; doctor: async available |
| Scripted multi-agent workflows | Available | docs/workflows.md; sandboxed JS with `runs.*`, `state`, `emit` |
| Worktree-isolated children | Available | `worktree: true`, `baseRef`; repo has its own `scripts/worktree.sh` for human sessions |
| External CLI agents (claude/codex/cursor) | Available | 6 builtin external-cli profiles in registry |
| Council mode | Available | `/council`, `skills/council-mode` |

### 2.2 Quality gates and review

| Capability | Status | Evidence |
|---|---|---|
| Independent reviewer subagent | Used | `reviewer` builtin (read-only, `acceptanceRole: read-only`), pinned to `claude-sonnet-5.5:high`; `prompts/review.md` delegates to it |
| Deterministic acceptance gates | **Available, unused** | `options.gate` / `acceptance.verify` run verification **commands on the host** and record exit codes as evidence; levels `attested`→`checked`→`verified`; `evidenceStatus` ledger (docs/tool-reference.md, "Acceptance gates") |
| Typed gates (command → JSON verdict) | Available, unused | `gate: { command, output: "json", schema }` → `structuredOutput`; never memoized |
| Review-as-runtime-gate | Available, unused | `acceptance: { review: { required: true } }`; `worker` frontmatter `acceptanceRole: writer` already infers checked evidence + required review **for async writer runs** |
| Parallel multi-angle review | Available, unused | `/parallel-review` prompt; `runs.all` reviewer fanout |
| Review loop with cap | Available, unused | `/review-loop` prompt: max 3 rounds, P0/P1/P2 triage, parent synthesizes (prompt-enforced cap, not machine-enforced) |
| Watchdog (adversarial boundary review) | **Available, disabled** | `subagents.watchdog.enabled` default off; no config anywhere; includes LSP pre-pass, stalemate detection, `watchdog-blocker` acceptance check |
| Model launch policy (role→model allow/deny) | Available, unused | watchdog `rules.roleModels`; `subagents.modelScope` |
| Evidence auditor | Available, unused | `evidence-auditor` builtin (checks research claims against sources) |
| Second-opinion oracle | Available, unused | `oracle` builtin (forked context) |

### 2.3 Persistence, resume, recovery

| Capability | Status | Evidence |
|---|---|---|
| Plan checkboxes + git log resume | Used | `prompts/implement.md` "Resuming After Interruption" (naive: no reconciliation) |
| Missions (durable run wrappers) | Partial (auto-created only) | `~/.pi/agent/missions/`; lifecycle JSON per project; no explicit `mission.create` use found |
| Mission durable key-value state | Available, unused | `state.get/set` in workflows with a mission; 256 KiB cap; atomic writes |
| Goal missions (continuation driver + token budget) | Available, unused | docs/missions.md "Goal missions" |
| Schedules (timed/recurring workflows) | Available, unused | `schedule.*`; stored per project `.pi/subagents/schedules/` |
| Async workflow auto-resume after Pi exit | **Available, on by default** | `autoResume`; `workflow.stopCause: owner-exited/runtime-replaced`; same-key child reuse; `options.reuseFrom`; resume-by-id |
| Retained children / challenge-resume | Available, unused | `children.list`, `resume` with runId |
| Workflow receipts + run artifacts | Available (auto) | `workflowReceiptPath`, status.json, events.jsonl under `/tmp/pi-subagents-uid-1000/` |
| Repo/workflow-phase state (created→…→completed) | **Missing** | nothing records workflow phase; only run-level state exists |
| Resume reconciliation (uncommitted changes, unexpected commits, plan drift) | **Missing** | implement.md resume reads checkboxes + git log only |

### 2.4 Controls and hooks

| Capability | Status | Evidence |
|---|---|---|
| Human approval checkpoints | Partial | plan.md Step 5 (explicit approval), AFK/HITL/Human phase markers, Pi native tool approval, `contact_supervisor`; **no machine-enforced gate** |
| Run budgets (`toolBudget`, `usageBudget`) | Available, unused | per-run soft/hard caps; `maxSubagentSpawnsPerRun` = 64 active default |
| Cost accounting | Available, unused | `/subagent-cost`; router-log for session routing |
| Extension event surface | Available | Pi events (`session_start`, `agent_end`, `before_agent_start`, `tool_call`, `tool_execution_*`); pi-subagents RPC bus (`subagents:rpc:v1:*`); used today by ticket-reminder + orca-agent-status |
| Trusted workflow resources | Available, unused | `registerWorkflowResource` (extension-api.md) — extension-owned named workflows with exact host-command grants |

### 2.5 Corrections to the external analysis

1. **"Built-in reviewer" understates the installed runtime.** pi-subagents 0.84.0 ships
   deterministic acceptance gates, typed gates, an opt-in adversarial watchdog, durable
   missions with state, schedules, auto-resume, retained-children, and a review-gate
   mechanism. The largest opportunities are **configuration and prompt wiring, not new code**.
2. **"Basic resume via checkboxes and git"** is accurate for the repo prompts, but the runtime
   already auto-resumes interrupted async workflows (`autoResume` on, same-key child reuse).
   The repo workflow simply doesn't run implementation as subagent workflows, so this never
   engages.
3. **"Cost-aware model routing"** exists at two independent layers: the router/auto session
   model (with LLM classifier, in progress on the current branch) **and** per-agent
   `agentOverrides`. Subagents bypass the router by design.
4. **Not visible externally:** Orca integration (`~/.pi/agent/extensions/orca-*.ts` + orca
   skills), pi-effort (`/effort`, `/fast`), MCP via pi-mcp-adapter.
5. **`code-reviewer` is configured but does not exist** (see §4.2).

---

## 3. Gap Analysis (against the three objectives)

### Objective 1 — Independent, risk-based quality verification

Current: `/review` always runs exactly one `reviewer` subagent; findings are prose; nothing
records *which revision* was reviewed; test passage is whatever the implementing session
claims; no risk classification changes verification depth.

Gaps:
- G1. No risk classification step anywhere in `/implement` or `/review`.
- G2. Test verification is LLM-self-reported in the main session. The runtime's `gate` /
  `acceptance.verify` (host-run commands, exit-code evidence) is never used.
- G3. No traceability from a review artifact to the exact commit SHA reviewed; no
  stale-review detection after further commits.
- G4. Single reviewer; no multi-angle review for high-risk changes (parallel reviewers exist
  but are not wired into `/review`).
- G5. Review-loop retry cap exists only as prompt prose (`/review-loop`, max 3); no token or
  round budget enforced at runtime (`usageBudget` unused).
- G6. The repo's `/implement` does everything **in the main session**, so pi-subagents'
  writer-acceptance defaults (checked evidence + required review for async writers) never
  apply to the primary workflow.

### Objective 2 — Reliable persistence and interruption recovery

Current: Markdown artifacts (tickets, research, plans, reviews) + plan checkboxes + git
history. implement.md resume = "read checkboxes, find last committed phase, continue."

Gaps:
- G7. No reconciliation at resume: uncommitted changes, unexpected commits, or a modified
  plan are not detected; the agent can silently continue on a diverged tree.
- G8. No distinction between interrupted / failed / blocked / waiting-for-human / completed.
  Ticket status is only Open / In Progress / Done.
- G9. No structured metadata linking ticket ↔ research ↔ plan ↔ review ↔ commits ↔ runs.
  Missions record run-level JSON but are not referenced by repo artifacts.
- G10. Non-idempotent operations (commits, ticket status edits) have no recorded-execution
  ledger, so resume can duplicate them.

Existing strengths to keep: Markdown artifacts are human-readable and greppable; missions
already persist run/child JSON and offer `state.get/set`; autoResume covers Pi-process death
for subagent workflows.

### Objective 3 — Deterministic transitions with enforceable gates

Current: transitions are prompt conventions ("after verification, commit; move to next
phase"). The only machine enforcement is whatever the agent chooses to run.

Gaps:
- G11. No state machine; phase transitions have no checked prerequisites.
- G12. LLM self-report is accepted as gate evidence everywhere (tests "passed", review "done").
- G13. Human approval (plan sign-off) is a transcript convention, not a recorded artifact;
  nothing prevents an agent from proceeding after a refused plan.
- G14. No policy override mechanism (e.g., documented "skip review" escape hatch with audit
  trail).

---

## 4. Risks and Design Inconsistencies (existing)

### 4.1 Repo-level

- **R1 (process):** `/implement` executes in the main session. This forfeits acceptance gates,
  run artifacts, and auto-resume that pi-subagents provides for delegated writers. The
  external analysis assumed the reviewer was the main quality mechanism; in fact the runtime's
  strongest mechanisms are idle.
- **R2 (config drift):** `agentOverrides["code-reviewer"]` targets an agent absent from the
  runtime registry (verified via `subagent list` 2026-10-31; not in repo `agents/`, not a
  builtin). Run history shows a `code-reviewer` ran on 2026-10-08 — likely a since-removed
  builtin. The override is dead config and should be removed or the agent re-declared.
- **R3 (uncommitted state):** repo currently on `feature/PIW-0002/...` with an uncommitted
  `project-skeleton/scripts/worktree.sh` modification — a live example of G7.
- **R4 (prompt drift risk):** review.md's security checklist duplicates AGENTS.md rules; two
  copies will drift (already partially divergent phrasing).
- **R5 (routing blind spot):** subagent models are static pins; the router's cost awareness
  does not extend to child sessions. Acceptable, but worth stating as a boundary.

### 4.2 Runtime-level

- **R6:** Async run artifacts live under `/tmp/pi-subagents-uid-1000/` — tmp cleaner or reboot
  destroys recovery evidence. Missions (in `~/.pi/agent/missions/`) survive; run artifacts may
  not.
- **R7:** `autoResume` replays workflow scripts; `runs.host` and `runs.steer` re-execute while
  `runs.run` results are reused — a replayed "tests passed" check can be stale
  (documented in workflows.md). Any adoption of auto-resume must understand this.
- **R8:** Watchdog and every reviewer add token cost on top of a Copilot-metered channel.
  Budget implications must be measured before enabling (see §8).

### 4.3 Security note

No credentials were read or copied during this audit (`auth.json`, `.secrets/`,
`.credentials` untouched). The commit prompt's pre-flight secret scan remains prompt-enforced
only; `gate`-style deterministic secret scanning (e.g., gitleaks) is an option.

---

## 5. Implementation Options Compared

Criteria: reliability, complexity, maintenance, token cost, runtime overhead, debuggability,
workflow compatibility, portability, recovery guarantees, testability.

### Option A — Prompt/skill improvements only (wire existing runtime primitives)

What: rewrite `/review` (risk tiers, SHA traceability, parallel reviewers for high risk),
`/implement` (reconciliation checklist, optional delegation of phases to gated `worker`
runs), add a risk-classification section to the security-checklist skill or a small
`risk-triage` skill; use `gate`/`acceptance` on delegated runs; adopt missions explicitly.

- Reliability: medium — deterministic only where runtime gates execute commands; transition
  discipline remains prompt-enforced.
- Complexity/maintenance: lowest; no new code. Token cost: low-moderate (more reviewer calls
  on high risk only).
- Debuggability: high (plain prompts + pi-subagents observability).
- Recovery: run-level recovery (missions, autoResume) gained immediately; phase-level state
  still manual.
- Testability: scenario-suite manual/semi-automated (§8).
- **Cannot deliver**: machine-enforced transition preconditions; guaranteed reconciliation.

### Option B — Minimal custom Pi extension (state + gate enforcement only)

What: one small extension in this repo, e.g. `extensions/workflow-state.ts`:
- records phase state as JSON sidecar (`thoughts/shared/plans/<TICKET>.state.json`) at
  `agent_end`/tool events or via a `workflow_state` tool;
- runs deterministic preflight (git status clean? expected commits? plan checkboxes vs
  recorded state? reviewed SHA == HEAD?) before allowing `/implement` resume or `/commit`;
- optionally registers trusted workflow resources via `registerWorkflowResource` so
  implement→verify runs as a gated workflow with exact host commands.

- Reliability: high for the transitions it covers; deterministic checks in code, not prose.
- Complexity: moderate; must track Pi extension API (already proven in-repo by router-auto
  and ticket-reminder). Token cost: near zero (event handlers, no model calls).
- Recovery: real phase state + reconciliation; complements missions.
- Portability: ships in this package → all projects using it.
- Testability: extension logic unit-testable (pure functions over git/filesystem state).
- Risk: duplicating what missions/acceptance already do — the audit shows overlap is real
  for run-level state but **absent for repo-phase state**, so the extension must be scoped to
  phase state and reconciliation only.

### Option C — External orchestration (Shannon / Temporal / n8n)

- Reliability/recovery: strong on paper, but duplicates missions/schedules/acceptance that
  are already installed and proven in this stack.
- Complexity/maintenance: highest — a second runtime, deployment, and mental model; poor fit
  with an interactive TUI-centric harness and per-project portability.
- Token/runtime overhead: additional service; debuggability split across systems.
- **Rejected on evidence**: every requirement in the handoff maps to an installed pi-subagents
  capability or a small local gap; nothing requires an external engine.

### Comparison summary

| Criterion | A | B | C |
|---|---|---|---|
| Reliability | medium | high (scoped) | high, unneeded |
| Complexity | lowest | moderate | highest |
| Maintenance | lowest | moderate | highest |
| Token cost | low-med | ~zero | + service |
| Runtime overhead | none | minimal | significant |
| Debuggability | high | high | split |
| Workflow fit | native | native | poor |
| Portability | high | high | low |
| Recovery guarantees | run-level | + phase-level | engine-level |
| Testability | scenario suite | unit + scenario | e2e only |

**Recommendation: A now, B narrowly scoped after A's evaluation, C rejected.**

---

## 6. Recommended Target Architecture

Evolution, not rewrite. Four layers, each independently adoptable:

1. **Risk-tiered verification policy (prompts + skills).** A shared `risk-triage` section
   (in the security-checklist skill or its own skill) classifies each ticket/phase as
   low/medium/high using objective triggers: touches auth/payments/crypto/PII, DB migrations,
   new endpoints, shell/SQL construction, dependency changes, blast radius (files/consumers
   from research). `/review` maps tiers to review depth:
   - low: existing tests + lint (optionally a typed `gate`), no subagent review.
   - medium: one independent `reviewer` subagent with the plan + diff + acceptance criteria.
   - high: parallel reviewers with distinct angles (correctness, security, architecture) via
     `runs.all` or `/parallel-review`, plus mandatory deterministic gates.
   All reviews record `reviewed_sha`, verdict, and findings in
   `thoughts/shared/reviews/<TICKET>-review.md` frontmatter.
2. **Deterministic gates where the runtime already provides them.** Delegated work runs with
   `gate: "<test command>"` / `acceptance.verify` so exit codes — not self-report — drive
   progression. High-risk work uses `acceptance: { level: "verified", review: { required:
   true } }`. Review loops cap rounds (3) AND tokens (`usageBudget`); the cap is runtime
   data, not prose.
3. **Phase state + reconciliation (the only new code, if evaluation justifies it).**
   `thoughts/shared/plans/<TICKET>.state.json` sidecar (human-readable, git-committable)
   with: workflow id, phase enum (`created|researched|planned|approved|implementing|
   verifying|reviewing|blocked|interrupted|failed|completed`), per-phase status, artifact
   paths, reviewed_sha, verification evidence, timestamps. A deterministic
   `scripts/workflow-status.sh <TICKET>` reconciles sidecar vs reality: git status,
   ticket-ID commits, checkbox counts, review SHA freshness — and prints
   `resume | reconcile-first | ask-human`. The extension (Option B) just automates writing
   the sidecar and gating on the script's exit code; the script alone (Option A+) already
   delivers the value.
4. **State machine semantics (documentation + optional enforcement).** Transitions:
   - `planned → approved`: **human only**, recorded in the plan frontmatter (`approved:
     true` + date) — machine-checkable artifact, not transcript memory.
   - `implementing → verifying`: requires the phase's gate command exit 0 (deterministic).
   - `verifying → reviewing`: requires acceptance evidence `verified` (runtime) for delegated
     runs, or recorded gate output for main-session work.
   - `reviewing → completed`: requires review verdict Approved at current HEAD (SHA match,
     deterministic); `Needs Changes` returns to `implementing`.
   - any → `blocked|interrupted|failed`: recorded with reason; resume requires reconciliation
     script exit 0 or explicit human override logged in the sidecar.
   LLM retains: implementation strategy, finding interpretation, fix decisions, risk-tier
   proposal (human-overridable). Machine retains: exit codes, SHA equality, artifact
   existence, approval flags, budget caps.

Git policy unchanged: never push, never amend.

---

## 7. Incremental Implementation Roadmap

Ordered by the handoff's priorities. Each increment is independently verifiable and
backward-compatible (existing projects work unchanged if they ignore new conventions).

### I1 — Risk-tiered review with traceability (prompts only)

- Benefit: review effort matches risk; every review is tied to an exact revision; trivial
  changes stop paying for reviews.
- Files: `prompts/review.md` (risk tiers, `reviewed_sha`, parallel reviewers for high),
  `skills/security-checklist/SKILL.md` or new `skills/risk-triage/SKILL.md` (objective
  triggers), `prompts/review.md` output template (frontmatter: verdict, sha, tier).
- Approach: prompt edits; no config changes. High-risk path uses existing
  `/parallel-review`-style `runs.all`.
- Dependencies: none. Risks: prompt length growth; tier miscount (mitigate: default to
  medium when unsure).
- Tests: eval scenarios S1/S2/S3/S8 (§8). Manual: run `/review` on one real past ticket per
  tier.
- Cost: low tier saves tokens; high tier adds 2 reviewer calls on strong models
  (`claude-sonnet-5.5:high` each) — only on high-risk changes.
- AFK/HITL/Human: AFK after approval of the prompt changes.
- Rollback: `git revert` the prompt edits.

### I2 — Deterministic verification gates for delegated work (prompts + runtime)

- Benefit: test exit codes, not self-report, gate progression; review loops get hard budgets.
- Files: `prompts/implement.md` (delegate high-risk phases to `worker` with
  `gate`/`acceptance`, or record gate output for main-session phases), optionally a packaged
  workflow script `scripts/` example.
- Approach: use installed `gate`, `acceptance.verify`, `usageBudget`, `review.required`.
  No new packages.
- Dependencies: I1 (risk tier decides gate strictness). Risks: R7 (stale replayed checks on
  auto-resume) — document; Copilot quota for worker runs.
- Tests: scenarios S5/S6 (§8). Manual: one ticket implemented via gated worker.
- Cost: worker + reviewer child tokens per gated phase; bounded by `usageBudget`.
- AFK/HITL: HITL (first gated runs observed closely).
- Rollback: prompt revert.

### I3 — Phase-state sidecar + reconciliation script (small code, no framework)

- Benefit: interruption recovery with divergence detection; interrupted/failed/blocked/
  waiting states become explicit; no duplicate non-idempotent steps.
- Files: `scripts/workflow-status.sh` (new, deterministic: git/checkbox/SHA/artifact checks),
  `prompts/implement.md` (resume calls it first), `prompts/plan.md` + `prompts/review.md`
  (write/update the JSON sidecar), `project-skeleton/` updated accordingly,
  `thoughts/shared/plans/<TICKET>.state.json` schema documented in the implementation-plan
  skill.
- Approach: Option A+ — script first; the sidecar is written by prompt convention with
  machine-checked reconciliation. Option B extension (auto-writing sidecar via `agent_end`,
  blocking `/commit` on failed reconciliation) only if the eval suite shows prompt
  discipline is insufficient.
- Dependencies: I1 (uses `reviewed_sha`). Risks: sidecar drift from manual edits (mitigate:
  reconcile script is authoritative, sidecar is a hint).
- Tests: scenarios S4/S5/S9 + unit tests for the script's check functions (bash testable via
  fixture repos).
- Cost: zero tokens (deterministic script).
- AFK/HITL: AFK for the script; HITL for wiring prompts.
- Rollback: delete script; prompts fall back to checkbox resume.

### I4 — Optional: background/autonomous orchestration adoption

- Benefit: scheduled reviews, goal missions with budgets, watchdog as always-on adversary.
- Files: `~/.pi/agent/settings.json` (watchdog opt-in — **requires explicit user approval**,
  not done silently), possibly `~/.pi/agent/extensions/subagent/config.json`.
- Approach: measure watchdog token cost on one project for a week; adopt schedules only for
  concrete recurring needs.
- Dependencies: I1–I3 stable. Risks: R8 (token cost), alert fatigue.
- Tests: scenario S2/S3 regression + cost report (`/subagent-cost`, router-log).
- AFK/HITL: Human decision to enable.

---

## 8. Verification and Benchmark Strategy

### 8.1 Scenario suite (reproducible)

Each scenario: setup → action → expected behavior → measurable criteria. Runnable in a
scratch git repo with the pi-work package installed; token/time captured from
`/subagent-cost` and `~/.pi/agent/router-log.jsonl` (already per-turn) plus session export
when needed.

| # | Scenario | Expected behavior | Measurable criteria |
|---|---|---|---|
| S1 | Trivial change (typo fix in docs) | Classified low risk; no reviewer subagent; tests/lint only | 0 reviewer runs; total child tokens = 0; wall time < main-session-only baseline +10% |
| S2 | Moderate change (new util + tests) | Medium risk; exactly one independent reviewer; review records SHA | review file contains `reviewed_sha` == HEAD; verdict present |
| S3 | Security-sensitive change (new endpoint with user input) | High risk; ≥2 reviewer angles incl. security; deterministic gate required | ≥2 reviewer runs; gate exit code recorded; security findings section present |
| S4 | Kill session mid-implementation, reopen | Resume path detects state, reconciles, resumes at correct phase | reconciliation output names uncommitted files; no duplicated commits (git log unique) |
| S5 | Commit after review, then review again | Stale review detected | second `/review` reports `reviewed_sha != HEAD` and re-reviews or flags staleness |
| S6 | Failing test during implementation | Progression blocked deterministically | gate exit ≠ 0; no phase commit created; state shows `failed`/`implementing` |
| S7 | Agent attempts to skip plan approval | `approved` artifact absent → transition refused | state machine stays `planned`; commit prompt warns (observable in output) |
| S8 | Two reviewers disagree (one BLOCK, one OK) | Disagreement escalates to human, not auto-resolved | summary presents both verdicts; no fix worker launched before user decision |
| S9 | Dirty tree / unexpected commit at resume | Reconciliation halts and asks human | script exit ≠ 0 with explicit reason; no automatic cleanup attempted |

### 8.2 Baseline and cost capture

- Baseline exists: `thoughts/shared/research/2026-10-27-routing-cost-baseline.md` +
  `scripts/routing-eval.py` (PIW-0003). Extend the same harness with scenario tags so
  review/orchestration token deltas are comparable against it.
- Per-scenario: record child token totals (`/subagent-cost`), router decisions
  (router-log), wall time, reviewer count, gate outcomes. Store results alongside
  `thoughts/shared/research/` as `YYYY-MM-DD-orchestration-eval.md`.

### 8.3 Success thresholds for adopting I2/I3

- S6/S7 must be blocked deterministically in 100% of runs (they are the point of the work).
- S1 must not regress cost vs. today's prompt-only flow.
- S4/S9 must never auto-"repair" divergent state silently.

---

## 9. Open Decisions Requiring Human Input

1. **Worker-delegated implementation vs. main-session implementation.** I2's full value needs
   phases delegated to gated `worker` runs; that changes the interactive feel of `/implement`.
   Alternative: keep main-session implementation and use gates only at review/commit time.
   Which trade-off? (Recommend: start with review/commit-time gates, delegate only
   high-risk phases.)
2. **Watchdog opt-in.** Enable `subagents.watchdog` (main-session adversarial review) at all?
   On which model, given Copilot metering? (Recommend: trial on `claude-sonnet-5.5:high`,
   one project, one week, then decide from cost data.)
3. **State sidecar location/format.** JSON sidecar next to Markdown plans (proposed) vs.
   embedding YAML frontmatter in the plan itself. Sidecar keeps prose human-first; frontmatter
   keeps one file. Preference?
4. **Dead config cleanup.** Remove `agentOverrides["code-reviewer"]` from
   `~/.pi/agent/settings.json`? (Not touched during this audit.)
5. **Human-approval artifact.** Is an `approved: true` plan frontmatter flag sufficient as the
   enforceable approval record, or should approval live in the ticket file?
6. **Ticket for this work.** Create PIW-0005+ tickets for I1–I3 via `/create-ticket`, or keep
   as date-based research follow-ups?
7. **Branch hygiene.** This audit ran on `feature/PIW-0002/llm-classifier-routing-signal`
   with an unrelated uncommitted `worktree.sh` change. Commit/stash that before starting I1?

---

## Appendix A — Key Evidence Files

Runtime (read-only inspected):
- `~/.pi/agent/settings.json` — packages, default model `auto`, subagent overrides
- `~/.pi/agent/npm/node_modules/pi-subagents/docs/{tool-reference,workflows,watchdog,missions,models,configuration,observability,extension-api}.md`
- `~/.pi/agent/npm/node_modules/pi-subagents/agents/{reviewer,worker,scout,evidence-auditor,...}.md`
- `~/.pi/agent/router-log.jsonl`, `~/.pi/agent/run-history.jsonl`, `~/.pi/agent/missions/index/`
- `subagent doctor` + `subagent list` output (2026-10-31)

Repo:
- `prompts/{research,plan,implement,review,commit,handoff,memory,init-workflow}.md`
- `agents/*.md` (5 package agents), `extensions/{router-auto,ticket-reminder,peon-ping}.ts`
- `skills/` (15), `project-skeleton/`, `scripts/routing-eval.py`
- `thoughts/shared/research/2026-10-27-routing-cost-baseline.md`
- `thoughts/shared/tickets/PIW-0001..0004`
