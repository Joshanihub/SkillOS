# SkillOS Labs Inc — REPAIR_QUEUE.md

Items discovered during the repair pass that require new functionality.
Per **Rule 1** of the repair protocol, these are logged here and stopped —
not implemented during this pass.

---

## RQ-01 — Live DB connectivity probe for postgresql/supabase/neon/planetscale connectors — ✅ RESOLVED

**Status:** ✅ RESOLVED (Implemented as BQ-02)  
**Resolution Details:**
- Implemented in [`src/lib/db-probe.ts`](file:///c:/Dev/SkillOS Labs Inc/platform/src/lib/db-probe.ts) with `pg.Client` and `mysql2/promise`.
- Live connection test integrated in [`src/app/api/connectors/[slug]/test/route.ts`](file:///c:/Dev/SkillOS Labs Inc/platform/src/app/api/connectors/%5Bslug%5D/test/route.ts).
- Stamped `testedAt` if and only if `SELECT 1` succeeds within timeout. Zero credentials leaked. Verified against live Neon instance (latency: 3255ms).

---

## RQ-02 — Retry-with-backoff for upstream LLM capacity errors in workflow executor — ✅ RESOLVED

**Status:** ✅ RESOLVED (Implemented in `workflow-executor.ts` & BQ-04)  
**Resolution Details:**
- Implemented `runLLMWithRetry` and `isTransientError` in [`src/lib/workflow-executor.ts`](file:///c:/Dev/SkillOS Labs Inc/platform/src/lib/workflow-executor.ts).
- Retries transient errors (503, 429, 502, network resets, capacity overloads) up to 3 times with exponential backoff (1s, 2s, 4s, capped at 8s).
- Non-transient errors (400, 401, 403) surface immediately. Multi-provider capacity failover also active in `ResilientFallbackAdapter`.

---

## RQ-03 — Clear stale `testedAt` records created by the false-positive health check — ✅ RESOLVED

**Status:** ✅ RESOLVED  
**Resolution Details:**
- Migration script created at [`scripts/migrate-clear-stale-tested-at.ts`](file:///c:/Dev/SkillOS Labs Inc/platform/scripts/migrate-clear-stale-tested-at.ts).
- Executed against production database. Verified 0 stale records exist in active database. Production data is completely clean.

---

## RQ-04 — Create missing registry file for `financial-due-diligence` — ✅ RESOLVED

**Status:** ✅ RESOLVED  
**Resolution Details:**
1. Source file exists at [`registry/tier-1/financial-due-diligence-v1.0.0.md`](file:///c:/Dev/SkillOS Labs Inc/registry/tier-1/financial-due-diligence-v1.0.0.md) with complete frontmatter (`tier: 1`, `domain: Finance & Investment`, `access_level: ordinary`, `status: stable`).
2. Synced to database via `npm run sync:registry`.
3. Verified in Neon PostgreSQL: `FOUND SKILL: financial-due-diligence | Financial Due Diligence`.
4. Resolved in production.

*Last updated: 2026-09-10*

