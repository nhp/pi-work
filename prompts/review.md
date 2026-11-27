---
description: "Review code changes for quality, security, performance, and completeness. Supports ticket-based reviews and custom-scope reviews."
argument-hint: "<TICKET-ID|branch|path|scope>"
---

# Code Review

Review code for: **$ARGUMENTS**

## Determine Review Scope

### If $ARGUMENTS is a ticket ID:
Find all related documents and code:
```
!`./scripts/ticket.sh $1`
```

1. Read the **ticket** to understand the acceptance criteria
2. Read the **plan** to understand what was supposed to be implemented
3. Find the relevant commits:
   ```
   !`git log --oneline --all --grep="$1" | head -20`
   ```
4. Review the actual code changes across those commits

### If $ARGUMENTS is a file path, branch, or description:
Review the specified scope directly. If it's a branch:
```
!`git diff main...$1 --stat`
```

## Two-Axis Review Process (parallel)

Run two reviewer subagents in parallel, both with fresh context windows:

- **Axis A: Standards & Risk**
- **Axis B: Spec/Completeness**

Do not merge the two axes while they are running. Keep findings separated so one axis cannot mask the other.

### Axis A: Standards & Risk

Use the **reviewer** subagent for this axis. Provide it with:
- The code diff or files
- AGENTS.md and any relevant standards docs
- Security checklist expectations from this prompt
- The smell baseline below

#### Standards & risk dimensions

##### Code Quality
- Does the code follow project patterns (from AGENTS.md)?
- Is error handling comprehensive?
- Is the code testable and tested?

##### Security

Load the **security-checklist** skill and use the **Quick Decision Matrix** to identify which categories apply to the changes being reviewed. Then verify:

- **Injection:** All user input parameterized/escaped — no string concatenation into SQL, shell commands, HTML, or templates
- **Cryptography:** No hardcoded secrets, no broken algorithms (MD5/SHA1/DES/ECB), no weak randomness (`Math.random`)
- **Access control:** Server-side authorization on all endpoints, path traversal protection, ownership verification
- **CSRF:** State-changing requests protected with CSRF tokens, cookie flags set (`Secure`, `HttpOnly`, `SameSite`)
- **Auth:** No default credentials, session IDs regenerated on login, JWT validated properly
- **Config:** Debug mode off, no internal error exposure, security headers present, SSL verification enabled
- **SSRF:** User-supplied URLs validated (scheme, hostname, no internal IPs)
- **Deserialization:** No unsafe deserializers (`pickle`, `yaml.load`, `ObjectInputStream`) on untrusted data
- **AI pitfalls:** No placeholder credentials, no deprecated libraries, no security features bypassed "for convenience"

##### Performance
- No N+1 queries or unnecessary operations
- Proper caching usage
- No unbounded operations

##### Side Effects
- Impact on existing functionality
- Backward compatibility
- Cache invalidation implications

##### Cleanup
- No debug code, console.log, commented-out code
- No TODO comments that should have been addressed
- No unnecessary file changes

##### Architecture Friction
- Did the implementation require awkward seams, shallow wrappers, or tests coupled to internals?
- Did the agent repeatedly edit the wrong place or duplicate logic because locality is poor?
- If yes, suggest `/improve-codebase-architecture` as a follow-up after review findings are addressed.

#### Smell baseline (judgement calls)

Apply these even when no explicit repo standard covers them. These are **heuristics** and should be reported as judgement calls, not hard failures:

- **Mysterious Name**: names do not reveal intent
- **Duplicated Code**: repeated logic shape in multiple files/hunks
- **Feature Envy**: method reaches into another object's data more than its own
- **Data Clumps**: same fields/params travel together repeatedly
- **Primitive Obsession**: primitive/string used where domain type is warranted
- **Repeated Switches**: same condition cascade repeated on same concept
- **Shotgun Surgery**: one logical change causes scattered edits
- **Divergent Change**: one module changed for unrelated reasons
- **Speculative Generality**: abstraction/hooks added without present need
- **Message Chains**: long navigation chains (`a.b().c().d()`)
- **Middle Man**: wrapper mostly delegates with no value
- **Refused Bequest**: inheritance where subclass rejects parent behavior

Rules:
- Repo-documented standards override baseline smells.
- If tooling already enforces a rule, don't duplicate it as a manual finding.

### Axis B: Spec/Completeness

Use a second **reviewer** subagent for this axis. Provide it with:
- The code changes (diff or file contents)
- The acceptance criteria (if ticket-based)
- The implementation plan (if available)
- The research document (if available — gives context on patterns and impact)

Review:

#### Completeness (ticket-based only)
- Are ALL acceptance criteria met?
- Is anything from the plan missing or incomplete?
- Are there unchecked items in the plan?

#### Scope correctness
- Is behavior added that was not requested?
- Does implemented behavior match intended behavior from ticket/plan?
- Are there partial implementations presented as complete?

## Output

Write the review to: `thoughts/shared/reviews/[TICKET-ID]-review.md` (or `YYYY-MM-DD-[scope].md` for non-ticket reviews)

Format:
```markdown
# Review: [Ticket ID or Scope]

**Date:** YYYY-MM-DD
**Verdict:** Approved | Needs Changes | Blocked

## Standards & Risk
(Findings from Axis A)

## Spec & Completeness
(Findings from Axis B)

## Combined Issue List
### Critical
(Must fix before merge)

### Warnings
(Should fix, but not blocking)

### Suggestions
(Optional improvements)

## Completeness Checklist
(Ticket-based only: acceptance criteria checklist with pass/fail)

## What's Good
(Acknowledge solid work)
```

End with a one-line summary stating counts per axis and worst issue within each axis.

Present the summary to the user after writing.
