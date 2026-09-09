# SkillOS — BUILD_QUEUE.md

**Version:** 1.0  
**Status:** Active Build Backlog  
**Context:** Features, architectural transitions, and system evolutions unblocked by the completion of the Repair Pass Protocol.

---

## BQ-01 — Background Queue Worker for Workflow Execution (Inngest) — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED (Commit pending)  
**Implementation Details:**
- **Inngest Client:** [`src/lib/inngest/client.ts`](file:///c:/Dev/SkillOS/platform/src/lib/inngest/client.ts) initialized.
- **Workflow Runner Function:** [`src/lib/inngest/functions/workflow-runner.ts`](file:///c:/Dev/SkillOS/platform/src/lib/inngest/functions/workflow-runner.ts) listens to `workflow/run.queued` and executes workflow runs asynchronously via `step.run("execute-workflow-run")`.
- **App Router Endpoint:** [`src/app/api/inngest/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/inngest/route.ts) exposes `{ GET, POST, PUT }` via `serve({ client, functions })`.
- **Decoupled Enqueue Dispatch:**
  - [`src/app/api/workflows/[workflowId]/runs/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/workflows/%5BworkflowId%5D/runs/route.ts) dispatches `workflow/run.queued` asynchronously when a run is queued.
  - [`src/app/api/workflows/[workflowId]/runs/[runId]/approve/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/workflows/%5BworkflowId%5D/runs/%5BrunId%5D/approve/route.ts) dispatches `workflow/run.queued` asynchronously when an approval transition occurs.
- **Verification Proof:** `npx tsc --noEmit` — Exit code **0**. All route handlers, functions, and Inngest v4 imports compiled cleanly.
- **Fallback Preserved:** Traditional batch sweeper (`processQueuedWorkflowRuns` in `src/lib/workflow-executor.ts`) remains operational for environments running without Inngest keys.

---

## BQ-02 — Live TCP Database Connectivity Probe (RQ-01)

**Target:** `platform/src/app/api/connectors/[slug]/test/route.ts`  
**Current State:** DB connectors (`postgresql`, `supabase`, `neon`, `planetscale`) validate URI scheme syntax (`formatValid: true`) without setting `testedAt` (BUG-02 fix).  
**What is needed:** A live connection probe using `pg` client with a strict 2-second `connect_timeout` executing `SELECT 1` and cleanly closing the connection pool.  
**Acceptance Criteria:**
1. Connection probe completes or aborts within 2000ms.
2. `testedAt` is stamped if and only if `SELECT 1` succeeds.
3. Network connection errors surface actionable troubleshooting guidance (e.g. "SSL required", "Host unreachable", "Authentication failed") without leaking connection strings or credentials.

---

## BQ-03 — Decision Accountability Audit Stream Export

**Target:** `platform/src/app/api/decisions/route.ts`  
**What is needed:** Automated export / webhook streaming of immutable decision records and alignment scores to external compliance archives (S3 / CloudWatch / Datadog).  
**Acceptance Criteria:**
1. Configurable webhook destination for `decision.created` events.
2. Cryptographic signature on exported decision payloads.

---

*Last updated: 2026-09-09*
