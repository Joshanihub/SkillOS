# SkillOS — BUILD_QUEUE.md

**Version:** 1.0  
**Status:** Active Build Backlog  
**Context:** Features, architectural transitions, and system evolutions unblocked by the completion of the Repair Pass Protocol.

---

## BQ-01 — Background Queue Worker for Workflow Execution (EARLY ITEM / HIGH PRIORITY)

**Discovered during:** Repair Pass Protocol (Pre-Mortem & Architecture Review)  
**Current State:**  
`processQueuedWorkflowRuns` in `platform/src/lib/workflow-executor.ts` runs in-process inside Next.js API route handlers. With exponential backoff (1s → 2s → 4s, capped at 8s) across multi-step skill chains, a single transient LLM capacity event can hold a serverless HTTP execution slot for 30–60+ seconds. Under real concurrent user load, this will exhaust serverless connection pools and trip Vercel execution timeouts (10s on Hobby, 60s on Pro).

**Architectural Decision:**

| Approach | Trade-Off | Operational Cost | Fit for SkillOS |
|---|---|---|---|
| **Option A: Inngest (Recommended for Serverless)** | Serverless-native event-driven execution. Steps are durable and resume automatically across HTTP boundaries. Built-in backoff, concurrency limits, and zero Redis infrastructure required. Integrates directly into Next.js App Router (`/api/inngest`). | Free tier → usage-based; zero operational infrastructure | High (natural fit for Next.js on Vercel) |
| **Option B: BullMQ + Redis** | Traditional background queue. Requires persistent Redis instance (Upstash or Redis Cloud) and a dedicated Node.js worker daemon (Railway or ECS) to poll and execute jobs. | Redis instance ($10-30/mo) + persistent worker container | High throughput, but adds infrastructure operational burden |

**Acceptance Criteria:**
1. `POST /api/workflows/run` commits the run to the database, dispatches a queue event, and returns HTTP 202 `{ runId, status: "queued" }` in `< 50ms`.
2. Each skill execution step executes as an isolated durable job with its own timeout and retry counter.
3. Next.js serverless execution slots are never held waiting for LLM backoffs.
4. Worker logs step lifecycle transitions (`step:start`, `step:retry`, `step:complete`, `step:failed`) with structured correlation IDs.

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
