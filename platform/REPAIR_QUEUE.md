# SkillOS — REPAIR_QUEUE.md

Items discovered during the repair pass that require new functionality.
Per **Rule 1** of the repair protocol, these are logged here and stopped —
not implemented during this pass.

---

## RQ-01 — Live DB connectivity probe for postgresql/supabase/neon/planetscale connectors

**Discovered by:** BUG-02 / BUG-03 repair pass  
**Affected file:** `src/app/api/connectors/[slug]/test/route.ts`  
**Current state:** URI format check only. `testedAt` was being set after a regex match
with no TCP handshake. Fixed in this pass to return `formatValid: true` without
setting `testedAt`.  
**What is needed:** A serverless-safe DB probe. Options:
- `pg` client with a short `connect_timeout` (1–2 s), `SELECT 1`, then disconnect.
- Route this through a Railway sidecar if Vercel edge limits are a constraint.  
**Risk:** Vercel hobby/pro runtimes have a 10 s max execution time; a TCP probe to a
cold Neon instance can exceed this. Test on Vercel first.  
**Acceptance criteria:** `testedAt` is set if and only if `SELECT 1` completes successfully.
False-positive health records must be cleared when this ships (one-time migration).

---

## RQ-02 — Retry-with-backoff for upstream LLM capacity errors in workflow executor

**Discovered by:** User report + code review of `src/lib/workflow-executor.ts`  
**Affected file:** `src/lib/workflow-executor.ts` → `runLLM()`  
**Current state:** `callLLM()` throws immediately on any error (including transient 503/429
from Anthropic). The catch in `processQueuedWorkflowRuns` marks the entire run as
`failed` with no retry. Every Anthropic capacity spike becomes a permanent user-facing
failure.  
**What is needed:**
```ts
// Pseudo-code — implement with exponential backoff
async function runLLMWithRetry(
  systemPrompt: string,
  userPrompt: string,
  context: { workflowId: string; skillName: string; cumulativeTokens: number },
  maxAttempts = 3,
): Promise<{ output: string; tokensUsed: number }> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await runLLM(systemPrompt, userPrompt, context);
    } catch (err) {
      const isRetryable = isTransientError(err); // 503, 429, ECONNRESET
      if (!isRetryable || attempt === maxAttempts) throw err;
      const delayMs = Math.min(1000 * 2 ** (attempt - 1), 8000); // 1s, 2s, 4s, cap 8s
      process.stderr.write(
        `[SkillOS Executor] Transient LLM error (attempt ${attempt}/${maxAttempts}). ` +
        `Retrying in ${delayMs}ms: ${err instanceof Error ? err.message : err}\n`
      );
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
```
**Acceptance criteria:**
- 503 and 429 are retried up to 3 times with exponential backoff.
- Non-retryable errors (400, 401, 403) are not retried.
- Retry attempts are logged to stderr with attempt number.
- After `maxAttempts` exhausted, the error surfaces as `WorkflowExecutionError` (same as now).

---

## RQ-03 — Clear stale `testedAt` records created by the false-positive health check

**Discovered by:** BUG-03 repair pass  
**Affected table:** `UserConnector`  
**Current state:** Every postgresql/supabase/neon/planetscale connector that was
"tested" before this fix has a `testedAt` value that does not represent a real connection
probe.  
**What is needed:** A one-time migration script that nulls out `testedAt` for all
`UserConnector` rows where `connector.slug IN ('postgresql', 'supabase', 'neon', 'planetscale')`.
Run after RQ-01 (live probe) ships so users get accurate status immediately.

```sql
UPDATE "UserConnector" uc
SET    "testedAt" = NULL
FROM   "Connector" c
WHERE  uc."connectorId" = c.id
  AND  c.slug IN ('postgresql', 'supabase', 'neon', 'planetscale')
  AND  uc."revokedAt" IS NULL;
```

---

---

## RQ-04 — Create missing registry file for `financial-due-diligence`

**Discovered by:** SCAN-C re-run (REPAIR 2)  
**Symptom:** `GET /skills/financial-due-diligence` returns 404 in production.  
**Root cause:** `getSkill()` reads from the filesystem registry. The skill exists in the DB (from a prior sync) but has no `.md` source file. `getAllSkills()` returns nothing for it → `notFound()`.  
**What is needed:**
1. Create `registry/tier-X/financial_due_diligence-v1.0.0.md` with correct frontmatter (`skill_name: financial_due_diligence`, `display_name`, `domain`, `tier`, `access_level`, `status`).
2. Run `npx ts-node scripts/sync-registry.ts` to populate the DB.
3. Verify `/skills/financial-due-diligence` returns 200.

**This is a content gap, not a code defect.**

*Last updated: 2026-09-09 by repair-pass protocol v1.0*
