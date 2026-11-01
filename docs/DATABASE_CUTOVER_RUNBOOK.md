# SkillOS — Zero-Downtime Production Database Cutover Runbook (Phase 4)

**Document Reference:** `docs/DATABASE_CUTOVER_RUNBOOK.md`  
**Classification:** Operational Runbook & SRE Deployment Procedure  
**Date:** 2026-11-01  
**Status:** IMPLEMENTED / AWAITING PLATFORM OWNER EXECUTION (Section 5.1)  

---

## 1. Cutover Overview & Invariants

This runbook dictates the procedure for cutting production application traffic from the **Temporary Neon Database** back to the restored **Original Neon Database**.

### 1.1 Invariants
- **Zero In-Flight Data Loss**: Pre-sync and post-sync reconciliation guarantees no delta records are left behind.
- **Fail-Fast Rollback**: If the original database encounters quota rejection, connection timeout (`P1001`), or circuit breaker trip during cutover, traffic is reverted to the temporary database within 2 minutes.
- **Section 5.1 Adherence**: The Platform Owner executes environment variable changes in Vercel; credentials are never transmitted in chat or logs.

---

## 2. Cutover Protocol: 3-Stage Transition

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Platform Owner
    participant Vercel as Vercel Production
    participant TempDB as Temporary Neon DB
    participant OrigDB as Original Neon DB
    participant CB as Circuit Breaker

    Note over Owner, OrigDB: Stage A — Verification & Pre-Sync
    Owner->>OrigDB: Verify Health (SELECT 1)
    Owner->>OrigDB: npx prisma migrate deploy (Apply 35 migrations)
    Owner->>OrigDB: Run Reconcile Script (Reconcile Temp -> Orig)
    
    Note over Owner, Vercel: Stage B — Production Cutover
    Owner->>Vercel: Update DATABASE_URL & DIRECT_URL to Original DB
    Owner->>Vercel: Trigger Instant Redeployment
    Vercel->>OrigDB: Initialize Connection Pool (max 10)
    Vercel->>CB: Circuit Breaker Status: CLOSED
    
    Note over Vercel, OrigDB: Stage C — Telemetry & Verification
    Vercel->>OrigDB: Process Read/Write Traffic
    Owner->>Vercel: Monitor /api/health and /api/health/db
    Owner->>TempDB: Place Temporary DB in Read-Only Quarantine (14 days)
```

---

## 3. Stage A: Pre-Sync & Target Health Verification (T-30 min)

1. **Verify Target Database Availability**:
   Platform owner verifies that the Original Neon compute endpoint is active and answering queries.
   ```bash
   # Direct check
   psql "$ORIGINAL_DIRECT_URL" -c "SELECT version();"
   ```

2. **Deploy Pending Migrations**:
   Deploy all 35 migrations to the original database using the direct connection string:
   ```bash
   cd platform
   DATABASE_URL="$ORIGINAL_POOLED_URL" DIRECT_URL="$ORIGINAL_DIRECT_URL" npx prisma migrate deploy
   ```
   *Verification criteria*: `All 35 migrations have been successfully applied.`

3. **Execute Non-Destructive Data Reconciliation**:
   Run dry-run first, then apply changes:
   ```bash
   # Dry run
   TEMPORARY_DATABASE_URL="$TEMPORARY_DATABASE_URL" ORIGINAL_DATABASE_URL="$ORIGINAL_DATABASE_URL" node platform/scripts/reconcile-production-db.mjs --dry-run

   # Commit writes
   TEMPORARY_DATABASE_URL="$TEMPORARY_DATABASE_URL" ORIGINAL_DATABASE_URL="$ORIGINAL_DATABASE_URL" APPLY_CHANGES=true node platform/scripts/reconcile-production-db.mjs
   ```

---

## 4. Stage B: Traffic Switch & Vercel Cutover (T-0)

1. **Navigate to Vercel Dashboard**:
   - Go to `SkillOS Platform` > **Settings** > **Environment Variables**.
2. **Update Database Variables**:
   - `DATABASE_URL`: Set to the Original Neon pooled connection string:
     ```
     postgresql://[USER]:[PASSWORD]@ep-[ORIGINAL]-pooler.ap-southeast-1.aws.neon.tech/[DBNAME]?sslmode=require&pgbouncer=true&connection_limit=10&pool_timeout=20
     ```
   - `DIRECT_URL`: Set to the Original Neon direct compute string:
     ```
     postgresql://[USER]:[PASSWORD]@ep-[ORIGINAL].ap-southeast-1.aws.neon.tech/[DBNAME]?sslmode=require
     ```
3. **Trigger Zero-Downtime Deployment**:
   - In Vercel, click **Redeploy** on the latest production deployment.
   - Vercel routes traffic smoothly to the new deployment once health checks pass.

---

## 5. Stage C: Post-Cutover Verification & Monitoring (T+5 min to T+48 hours)

1. **Production Health Checks**:
   - Test platform health endpoint: `curl -I https://platform.skillos.dev/api/health`
   - Test database connection probe: `curl -I https://platform.skillos.dev/api/health/db`
   - Verify founder access: Sign in with founder GitHub account and confirm `/dashboard` loads with unrestricted founder capabilities.
2. **Circuit Breaker Status**:
   - Inspect platform runtime logs. Verify `CircuitBreaker` remains in `CLOSED` state.
   - Verify zero occurrences of `DB_QUOTA_EXCEEDED` or `CircuitBreakerOpenError`.
3. **Quarantine Temporary Database**:
   - Keep the Temporary Neon database running in read-only mode for 14 days.
   - Do NOT delete or drop the temporary project until 14 days of flawless operation on the original database have passed.

---

## 6. Abort & Rollback Procedure (< 2 Minutes)

If any of the following abort triggers occur within the first 60 minutes of cutover:
- Circuit breaker enters `OPEN` state.
- Error logs show `DB_QUOTA_EXCEEDED` or repeated `P1001` connection errors.
- Unhandled schema or constraint exceptions.

### 6.1 Rollback Execution
1. Open Vercel > **Settings** > **Environment Variables**.
2. Revert `DATABASE_URL` and `DIRECT_URL` back to the Temporary Neon database connection strings.
3. Click **Promote / Instant Rollback** on the previous working deployment in Vercel.
4. Production traffic is restored to the temporary database in < 60 seconds.

---

## 7. Operational Readiness Checklist

- [x] Phase 1 Audit completed ([DATABASE_RESTORATION_AUDIT.md](DATABASE_RESTORATION_AUDIT.md)).
- [x] Phase 2 Reconciliation Plan approved ([DATABASE_RECONCILIATION_PLAN.md](DATABASE_RECONCILIATION_PLAN.md)).
- [x] Reconciliation script implemented (`platform/scripts/reconcile-production-db.mjs`).
- [x] Stage A, B, and C protocols documented and reviewed.
- [ ] Platform Owner credential injection: `BLOCKED — AWAITING PLATFORM OWNER CONFIGURATION`.
