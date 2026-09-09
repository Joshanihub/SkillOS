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

## BQ-02 — Live TCP Database Connectivity Probe (RQ-01) — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Probe Implementation:** [`src/lib/db-probe.ts`](file:///c:/Dev/SkillOS/platform/src/lib/db-probe.ts) implements `probeDatabaseConnection` supporting `postgresql`, `supabase`, `neon`, and `planetscale`.
- **Protocol Handlers:**
  - PostgreSQL / Supabase / Neon: `pg.Client` with dynamic SSL resolution, bounded timeout, and automatic connection teardown via `finally { await client.end(); }`.
  - PlanetScale: `mysql2/promise` with SSL verification, bounded timeout, and clean disconnect.
- **Route Integration:** [`src/app/api/connectors/[slug]/test/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/connectors/%5Bslug%5D/test/route.ts) invokes `probeDatabaseConnection(slug, secret)`. `testedAt` is stamped if and only if `SELECT 1` completes successfully.
- **Security & Error Sanitization:** SQLSTATE codes (`28P01`, `3D000`, `42501`, `ECONNREFUSED`, `ENOTFOUND`, `ETIMEDOUT`, SSL errors) mapped to actionable troubleshooting guidance. Zero credentials, passwords, or connection strings leaked in responses or logs.
- **Verification Proof:**
  - Live Neon PostgreSQL probe passed: `ok: true`, latency: 3255ms, verified `SELECT 1`.
  - Authentication failure test passed: caught `28P01`, zero credentials leaked.
  - Timeout enforcement passed: non-routable IP aborted at 1517ms.
  - Full details in [`SkillOsTests.md`](file:///c:/Dev/SkillOS/SkillOsTests.md).

---

## BQ-03 — Decision Accountability Audit Stream Export

**Target:** `platform/src/app/api/decisions/route.ts`  
**What is needed:** Automated export / webhook streaming of immutable decision records and alignment scores to external compliance archives (S3 / CloudWatch / Datadog).  
**Acceptance Criteria:**
1. Configurable webhook destination for `decision.created` events.
2. Cryptographic signature on exported decision payloads.

---

*Last updated: 2026-09-09*
