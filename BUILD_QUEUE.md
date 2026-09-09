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

## BQ-03 — Decision Accountability Audit Stream Export — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Audit Stream Module:** [`src/lib/decision-audit-stream.ts`](file:///c:/Dev/SkillOS/platform/src/lib/decision-audit-stream.ts) handles envelope generation (`specVersion: "1.0"`, `eventType: "decision.created"`, unique `eventId`), HMAC-SHA256 signature calculation, signature verification with `timingSafeEqual`, and resilient HTTP webhook delivery.
- **Route Integration:** [`src/app/api/decisions/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/decisions/route.ts) dispatches signed audit events asynchronously upon successful creation of a `decisionRecord` without blocking or degrading the primary persistence transaction.
- **Security & Headers:** Delivers `X-SkillOS-Event`, `X-SkillOS-Delivery`, `X-SkillOS-Timestamp`, and `X-SkillOS-Signature` (`sha256=<hmac>`) to the destination configured via `DECISION_AUDIT_WEBHOOK_URL` and `DECISION_AUDIT_WEBHOOK_SECRET`.
- **Automated Test Suite:** [`src/lib/decision-audit-stream.test.ts`](file:///c:/Dev/SkillOS/platform/src/lib/decision-audit-stream.test.ts) (executed via `npm run test:decision-audit-stream`) verifies envelope compliance, cryptographic signature validation, live HTTP webhook transmission, graceful HTTP 500 error handling, and unconfigured no-op behavior. All 5 tests passing.
- **Full details in [`SkillOsTests.md`](file:///c:/Dev/SkillOS/SkillOsTests.md).**

---

## BQ-04 — Multi-Provider Model Resilience & Automatic Capacity Failover — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Provider Adapters:**
  - [`src/lib/adapters/gemini.ts`](file:///c:/Dev/SkillOS/platform/src/lib/adapters/gemini.ts): Native Google Generative Language API adapter with `systemInstruction`, structured JSON mode, and full token usage tracking.
  - [`src/lib/adapters/mistral.ts`](file:///c:/Dev/SkillOS/platform/src/lib/adapters/mistral.ts): Mistral AI REST adapter with token tracking and robust error decoding.
  - [`src/lib/adapters/openrouter.ts`](file:///c:/Dev/SkillOS/platform/src/lib/adapters/openrouter.ts): Universal OpenRouter gateway with attribution headers (`HTTP-Referer`, `X-Title`).
  - [`src/lib/adapters/resilient-fallback.ts`](file:///c:/Dev/SkillOS/platform/src/lib/adapters/resilient-fallback.ts): Dynamic resilience wrapper that intercepts transient upstream errors (503, 429, 502, socket reset, capacity exhaustion) and transparently fails over to the next available configured provider in priority order.
- **Factory Integration:** [`src/lib/adapters/index.ts`](file:///c:/Dev/SkillOS/platform/src/lib/adapters/index.ts) dynamically constructs a multi-provider fallback chain based on active environment keys (`ANTHROPIC_API_KEY` → `GEMINI_API_KEY` → `OPENAI_API_KEY` → `MISTRAL_API_KEY` → `OPENROUTER_API_KEY`).
- **Security & Integrity:** Zero leakage of provider API keys in error streams or logs; non-transient errors (400, 401, prompt format) are never retried to prevent quota burning.
- **Automated Verification:** [`src/lib/adapters/adapters.test.ts`](file:///c:/Dev/SkillOS/platform/src/lib/adapters/adapters.test.ts) verifies all 5 providers and proves live failover behavior under simulated 503 capacity outages (9/9 tests PASS).

---

## BQ-05 — Persistent Knowledge Document Store — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Prisma Model:** `KnowledgeDocument` added to [`prisma/schema.prisma`](file:///c:/Dev/SkillOS/platform/prisma/schema.prisma). Fields: `sourceId`, `sourceType`, `title`, `content` (up to 10 000 chars), `url` (unique — dedup key), `authorityScore` (0–100), `publishedAt`, `retrievedAt`, `expiresAt` (TTL support), `metadata` (JSON). Indexes on `sourceType`, `authorityScore`, `retrievedAt`, `expiresAt`.
- **Persisted Source:** [`src/lib/knowledge/sources/persisted.ts`](file:///c:/Dev/SkillOS/platform/src/lib/knowledge/sources/persisted.ts) — `PersistedKnowledgeSource` queries the local DB first (zero-latency, zero-cost) before live external sources. Multi-term client-side re-ranking by term hit count × authority score.
- **Persist Helper:** [`src/lib/knowledge/persist.ts`](file:///c:/Dev/SkillOS/platform/src/lib/knowledge/persist.ts) — `persistKnowledgeItems()` upserts on `url` (dedup) or inserts new for URL-less documents. Per-item failure is non-fatal; one bad document never aborts a batch.
- **Registry:** `PersistedKnowledgeSource` registered first in [`src/lib/knowledge/source-registry.ts`](file:///c:/Dev/SkillOS/platform/src/lib/knowledge/source-registry.ts) so local DB is always queried before Tavily.
- **DB Migration:** `prisma db push` applied to Neon PostgreSQL — `KnowledgeDocument` table live in production.

---

## BQ-06 — Live Knowledge Ingestion API + Async Pipeline — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Ingest Endpoint:** [`src/app/api/knowledge/ingest/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/knowledge/ingest/route.ts) — `POST /api/knowledge/ingest`. Accepts `{ url, text, title, sourceId, authorityScore, expiresAt, ttlDays, metadata }`. Auth: session or Bearer API key. Returns 202 immediately; never blocks on scraping time.
- **Inngest Function:** [`src/lib/inngest/functions/knowledge-ingest.ts`](file:///c:/Dev/SkillOS/platform/src/lib/inngest/functions/knowledge-ingest.ts) — `knowledge/document.ingested`. Two isolated Inngest steps: (1) acquire-content via Tavily extract API, (2) persist-document via `persistKnowledgeItems`. Retries: 3×. Concurrency: 10 parallel ingests.
- **Authority Scoring:** Automatic domain heuristic (`.gov`→92, `.edu`→88, major news→85, `.org`→75, `.com`→65). User-overridable.
- **Registered:** `knowledgeIngest` added to Inngest serve handler in [`src/app/api/inngest/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/inngest/route.ts).

---

## BQ-07 — Workflow Knowledge Grounding (Phase A) — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Workflow Executor:** [`src/lib/workflow-executor.ts`](file:///c:/Dev/SkillOS/platform/src/lib/workflow-executor.ts) now runs `knowledgeLayer.retrieveAndTag()` **concurrently** with each `activate_skill` MCP call using `Promise.allSettled`. Retrieved evidence is prepended to the system prompt as a `## Grounded Knowledge Context` block with evidence state and authority score.
- **Non-fatal Degradation:** If knowledge retrieval fails, execution continues with the ungrounded skill prompt. Grounding failures are logged to stderr but never abort a workflow run.
- **Autonomous Engine:** [`src/lib/autonomous.ts`](file:///c:/Dev/SkillOS/platform/src/lib/autonomous.ts) — both stubs replaced with real LLM calls: `generateSyntheticBenchmark` uses `callLLM` with knowledge-layer grounding; `triggerContinuousValidation` runs 3 live LLM evaluations and returns actual pass/fail counts.

---

## BQ-08 — Scheduled RSS/Atom Feed Ingestion Engine — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Inngest Cron Function:** [`src/lib/inngest/functions/rss-ingest.ts`](file:///c:/Dev/SkillOS/platform/src/lib/inngest/functions/rss-ingest.ts) runs on an hourly schedule (`0 * * * *`) and on-demand via `knowledge/rss.poll`.
- **Feed Parser:** Lightweight, zero-dependency XML parser (`parseRssOrAtomXml`) handles both RSS 2.0 and Atom 1.0 specifications, extracts titles, clean plaintext summaries (HTML stripped, CDATA unwrapped, entities decoded), canonical URLs, and publication dates.
- **Default Curated Feeds:** arXiv cs.AI (92 authority), MIT Technology Review AI (85 authority), Hacker News Top (72 authority). Custom feeds supported dynamically via event payload.
- **URL Deduplication & Expiry:** Persists into `KnowledgeDocument` via `persistKnowledgeItems`, automatically upserting and skipping duplicates while respecting source TTLs.
- **Automated Verification:** [`src/lib/inngest/functions/rss-ingest.test.ts`](file:///c:/Dev/SkillOS/platform/src/lib/inngest/functions/rss-ingest.test.ts) passing (3/3 tests).

---

## BQ-09 — Knowledge Store Admin UI & Management API — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Management API:** [`src/app/api/knowledge/route.ts`](file:///c:/Dev/SkillOS/platform/src/app/api/knowledge/route.ts) supports `GET` (search, source filter, status filter, pagination), `DELETE` (purge document by ID), and `POST` (trigger on-demand feed polling).
- **Dashboard Workspace:** [`src/app/dashboard/knowledge/page.tsx`](file:///c:/Dev/SkillOS/platform/src/app/dashboard/knowledge/page.tsx) and [`KnowledgeDashboard.tsx`](file:///c:/Dev/SkillOS/platform/src/app/dashboard/knowledge/KnowledgeDashboard.tsx).
- **Interactive Capabilities:** Real-time query search, source type filtering, live metrics cards (Total Documents, Active in Grounding, Expired, Average Authority Score), quick ingest modal (URL scrape or raw text paste with custom authority score & TTL), document details modal with formatted metadata preview, and feed poll dispatch.
- **Platform Navigation:** Knowledge Engine registered under `PLATFORM_APPS` in [`src/app/dashboard/page.tsx`](file:///c:/Dev/SkillOS/platform/src/app/dashboard/page.tsx).

---

## BQ-10 — Semantic Vector Embeddings & Hybrid Similarity Retrieval — ✅ IMPLEMENTED

**Status:** ✅ RESOLVED  
**Implementation Details:**
- **Vector Embeddings Module:** [`src/lib/knowledge/embeddings.ts`](file:///c:/Dev/SkillOS/platform/src/lib/knowledge/embeddings.ts) provides dense vector representations for queries and documents:
  - OpenAI `text-embedding-3-small` (when `OPENAI_API_KEY` present).
  - Gemini `text-embedding-004` (when `GEMINI_API_KEY` present).
  - Universal dense local embedding algorithm (256-dimensional subword 3-gram and token hashing on unit hypersphere) guaranteeing zero external network dependency, deterministic similarity, and zero latency.
- **Hybrid Similarity & RRF:** Combines vector cosine similarity (45%), lexical keyword/phrase relevance (35%), and domain authority score (20%) via `computeHybridScore`.
- **Persisted Store Upgrade:** [`src/lib/knowledge/sources/persisted.ts`](file:///c:/Dev/SkillOS/platform/src/lib/knowledge/sources/persisted.ts) upgraded from single-term LIKE match to multi-term candidate pool retrieval followed by hybrid semantic re-ranking.
- **Automated Verification:** [`src/lib/knowledge/embeddings.test.ts`](file:///c:/Dev/SkillOS/platform/src/lib/knowledge/embeddings.test.ts) passing (5/5 tests).

---

*Last updated: 2026-09-10*

