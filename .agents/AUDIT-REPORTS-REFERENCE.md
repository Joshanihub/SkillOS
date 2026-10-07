# SkillOS Audit Reports — Assistant Reference

> **For any assistant reading this**: when Joshua asks for either of the two reports below, this file tells you exactly what he is asking for, what the criteria are, and what evidence format to use. Do not guess — follow this spec precisely.

---

## Report 1 — "Production Readiness & Security Audits"

**When Joshua asks for this**, he wants a cross-checked audit report covering four sections. Each section must show the criterion, the current status (PASS / FAIL / BLOCKED / UNVERIFIED), and the concrete evidence that backs the status.

### Section 1 — P0 Zero-Egress Network Boundary

**What it checks**: Restricted or confidential data never causes outbound TCP/TLS packets to reach third-party frontier cloud APIs (OpenAI, Anthropic, Google Generative Language, Mistral, OpenRouter).

**Test file**: `platform/src/lib/security/e2e-network-egress.test.ts`

**Done criteria**:
- `net.Socket.connect`, `http.request`, `https.request`, `globalThis.fetch` are all intercepted at runtime
- 6 test scenarios pass with 0 outbound frontier socket leakage
- Fail-closed behaviour confirmed for unclassified inputs

**Evidence required when reporting**:
```
TEST RUN DATE:
COMMIT:
COMMAND: npm run test -- e2e-network-egress
OUTPUT: [full terminal output]
TESTS PASSED: [ X / 6 ]
OUTBOUND SOCKET LEAKAGE: [0 bytes / other]
VERDICT: [PASS / FAIL + reason]
```

---

### Section 2A — Accessibility & Focus Management (WCAG 2.1 AA)

**What it checks**: Keyboard navigation, focus restoration, Escape key trapping, aria-live announcements, and reduced-motion compliance across `UserGuideAssistant.tsx`, `Nav.tsx`, `ChangelogNavBadge.tsx`.

**Done criteria**:
- Closing a modal/drawer restores focus to the invoking trigger
- Escape on a sub-modal closes only the sub-modal; Escape on main drawer closes cleanly
- `aria-live="polite"` region announces lifecycle milestones without token-level noise
- `@media (prefers-reduced-motion: reduce)` collapses all decorative animations to instant opacity

**Evidence required when reporting**:
```
TEST DATE:
COMPONENT TESTED:
KEYBOARD NAVIGATION: [PASS / FAIL — exact failure description]
ESCAPE KEY TRAPPING: [PASS / FAIL — sub-modal / main drawer]
ARIA-LIVE ANNOUNCEMENTS: [PASS / FAIL — screen reader or AT confirmation]
REDUCED-MOTION: [PASS / FAIL]
WCAG 2.1 AA VERDICT: [PASS / FAIL]
EVIDENCE: [screenshot / video / audit tool output]
```

---

### Section 2B — WebGPU Workload Benchmark

**What it checks**: The benchmark harness in `platform/src/lib/benchmark/webgpu-workload-benchmark.test.ts` runs correctly, computes valid hardware metrics, gracefully falls back in non-WebGPU environments, and is accessible from the admin security route.

**Done criteria**:
- 4 benchmark tests pass
- Admin route `/admin/security` exposes the benchmark payload (200 OK)
- Developer dashboard panel visible with one-click benchmark trigger

**Evidence required when reporting**:
```
TEST RUN DATE:
COMMAND: npm run test -- webgpu-workload-benchmark
OUTPUT: [full terminal output]
TESTS PASSED: [ X / 4 ]
ADMIN ROUTE STATUS: [/admin/security → 200 OK / other]
BENCHMARK DASHBOARD: [visible — yes / no]
EVIDENCE: [screenshot of admin security panel]
VERDICT: [PASS / FAIL]
```

---

### Section 3 — User Guide Assistant Streaming UX

**What it checks**: The Guide Assistant delivers real SSE streaming, progresses through all lifecycle states, announces completion to screen readers, and shows provenance chip and action cards.

**State machine**: `idle -> submitting -> retrieving -> generating -> streaming -> complete / error`

**Done criteria**:
- SSE chunks from `streamGenerateContent?alt=sse` observed in browser DevTools Network tab
- No setTimeout character delays
- `aria-live="polite"` region fires on state transitions
- Floating down-arrow pill appears when user scrolls up during streaming
- Quiet provenance chip replaces diagnostic badge
- Action cards have category tag, title, description, and action arrow

**Evidence required when reporting**:
```
TEST DATE:
PRODUCTION URL: https://founderskillos.xyz
STREAMING ACTIVE: [yes / no — SSE observed in DevTools]
STATE MACHINE STAGES OBSERVED: [list stages seen]
ARIA-LIVE ANNOUNCED: [yes / no]
AUTO-SCROLL PILL VISIBLE: [yes / no]
PROVENANCE CHIP: [visible / not visible]
ACTION CARDS: [visible / not visible]
EVIDENCE: [screenshot or video URL]
VERDICT: [PASS / FAIL]
```

---

### Section 4 — MCP Production Verification

**What it checks**: All 45 declared MCP tools at https://founderskillos.xyz/api/mcp are operational. Current baseline: 44/45 operational, create_workflow blocked on GEMINI_API_KEY not set in Vercel.

**Done criteria for 45/45**:
- GEMINI_API_KEY added to Vercel production environment
- create_workflow invoked externally with schema-valid input
- Response is semantically valid (not WORKFLOW_DESIGN_UNAVAILABLE)
- Build, typecheck, and lint all pass

**Evidence required when reporting**:
```
TEST DATE:
TARGET: https://founderskillos.xyz/api/mcp
COMMIT:
TOOLS TESTED: [ X / 45 ]
VERIFIED: [ X ]
BLOCKED: [ X ]
FALSE POSITIVES: [ X ]
CREATE_WORKFLOW: [PASS / FAIL — actual error or response body]
BUILD: [PASS / FAIL]
TYPECHECK: [PASS / FAIL]
LINT: [PASS / FAIL]
VERCEL DEPLOY ID:
EVIDENCE: [URL + response body / Vercel dashboard screenshot]
REMAINING BLOCKER: [exact description or none]
MCP MATRIX SCORE: [ X / 45 ]
```

---

## Report 2 — "CEO Daily Brief / Execution & Accountability Plan"

**When Joshua asks for this**, he wants a single-day operating plan structured as a priority queue with:
1. A P0 production blocker with exact done criteria (not a progress percentage)
2. A P1 FlyRank requirement (kept strictly separate from Anthropic Academy)
3. Learning path targets (one defined unit per path, not passive hours)
4. Secondary SkillOS work (only launch-readiness items)
5. An end-of-day report template for Joshua to fill in

### Structure every CEO Daily Brief must follow

```
# CEO Operating Brief — [Date]

One-sentence objective for the day (no scope creep allowed)

## Priority Queue

P0 — [Blocker name]
- What: [exact deliverable]
- Done means: [checklist of gates — all must be true]
- Evidence format: [what to attach]

P1 — [Next priority]
[repeat]

## October 20 Runway Test
Does this produce: shipped production change / verified production behavior /
completed certification / deployable artifact / concrete business infrastructure / documented evidence?
If not — it waits.

## End-of-Day Report (Joshua fills in)
[Template with every field blank — blank = UNVERIFIED]
```

### Key rules for every CEO Brief
- No progress percentages — only: completed / demonstrated / verified / still blocked
- create_workflow is a separate P0 item until MCP matrix reaches 45/45
- FlyRank AI Fluency (5 assignments + capstone) is tracked separately from Anthropic Academy certificates — never conflate them
- SKILLOSUSERGUIDE_API_KEY is strictly for the Guide Assistant — never mix with platform GEMINI_API_KEY
- Any claim of completion must have an attached artifact, URL, commit, test output, or screenshot

### Evidence standard for every CEO Brief item

```
TASK:
[exact task name]

INTENDED DELIVERABLE:
[what must exist when done]

COMPLETED:
[exact result]

EVIDENCE:
[URL / commit / test output / screenshot / certificate]

FAILED OR BLOCKED:
[exact problem with technical diagnosis]

FALSE POSITIVES FOUND:
[anything previously assumed working that failed]

NEXT BLOCKER:
[single highest remaining blocker]

TIME SPENT:
[rough duration]
```

---

## Credential Map (never mix these)

| Key | Scope | Used By |
|---|---|---|
| SKILLOSUSERGUIDE_API_KEY | Guide Assistant only | src/lib/user-guide-assistant.ts, /api/user-guide |
| GEMINI_API_KEY | Platform inference + workflow design | src/lib/adapters/gemini.ts, src/lib/workflow-designer.ts, MCP tools |
| ANTHROPIC_API_KEY | Platform inference fallback | src/lib/adapters/anthropic.ts |

---

## CEO Standard (applies to both reports)

If you cannot independently point to the artifact, production response, submission, deployment, test result, or dashboard change — it stays UNVERIFIED.

completed != demonstrated != verified — these are three distinct states. Report them honestly.
