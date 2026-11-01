# SkillOS — Database Disaster Recovery & Business Continuity Plan (Phase 8)

**Document Reference:** `docs/DATABASE_DISASTER_RECOVERY.md`  
**Classification:** Disaster Recovery (DR), Business Continuity & Backup Strategy  
**Date:** 2026-11-01  
**Status:** IMPLEMENTED  

---

## 1. Disaster Recovery Objectives (RPO & RTO)

| Metric | Target SLA | Strategy & Mechanism |
| :--- | :--- | :--- |
| **Recovery Point Objective (RPO)** | **< 5 Minutes** | Continuous Write-Ahead Log (WAL) archiving via Neon Serverless storage architecture. |
| **Recovery Time Objective (RTO)** | **< 15 Minutes** | Instant point-in-time branch creation and zero-downtime Vercel connection string cutover. |
| **Degraded Read Availability** | **100% (Zero Downtime)** | Local-first embedded catalog replica serves skill invocations even if Postgres compute is completely offline. |

---

## 2. Neon Instant Branching Strategy

Neon provides copy-on-write, instant database branching at the storage engine layer. This capability is integrated into our operational runbooks:

```
[Production Main Branch] (ep-authoritative-main)
       │
       ├─── (Copy-on-Write instant branch) ───> [Pre-Migration Validation Branch] (ep-staging-test)
       │                                            │ (Run: npx prisma migrate deploy)
       │                                            │ (Verify zero errors / no lock contention)
       │
       └─── (Point-in-Time Restore Branch) ───> [Disaster Recovery Snapshot Branch] (ep-recovery-t0)
```

### 2.1 Pre-Migration Branch Testing Protocol
Before applying any future major schema migration to production:
1. Create a transient branch: `neon branch create --name migrate-test --parent main`.
2. Execute `DATABASE_URL=... DIRECT_URL=... npx prisma migrate deploy` against the test branch.
3. Validate data integrity and application read/writes.
4. Delete the test branch and proceed to apply to `main`.

---

## 3. Temporary Database Retention & Quarantine Policy

To ensure 100% data recovery guarantee following the cutover:
1. **14-Day Read-Only Standby Quarantine**:
   - The Temporary Neon database will **NOT** be deleted, reset, or modified for a minimum of **14 calendar days** following production cutover.
   - The compute endpoint is set to read-only or suspended state to prevent write divergence while preserving all interim state.
2. **Decommissioning Criteria**:
   - Decommissioning may only occur after:
     1. 14 continuous days of error-free operation on Original Neon DB.
     2. Zero discrepancies reported in user account balances, subscriptions, or agent seats.
     3. Formal Platform Owner sign-off.

---

## 4. Disaster Recovery Scenarios & Runbooks

### 4.1 Scenario A: Neon Regional Outage or Catastrophic Quota Lock
1. **Detection**: Circuit breaker trips with `DB_QUOTA_EXCEEDED` or `DB_UNREACHABLE`.
2. **Automatic Mitigation**: Embedded catalog replica immediately takes over all skill, connector, and workflow catalog reads (99% of user-facing operations stay online).
3. **Failover Execution**:
   - Platform Owner updates `DATABASE_URL` in Vercel to point to the Standby Database (the preserved Temporary DB or secondary replica branch).
   - Instant redeploy in Vercel.
   - Time to restore full write capability: **< 5 minutes**.

### 4.2 Scenario B: Accidental Table Drop or Malformed Migration
1. **Point-in-Time Restore**:
   - Navigate to Neon Console > **Branches** > **Create Branch from Time**.
   - Select timestamp immediately prior to the corrupting event (e.g. `T - 2 minutes`).
2. **Cutover**:
   - Update Vercel `DATABASE_URL` / `DIRECT_URL` to point to the restored branch endpoint.
   - Run health checks (`/api/health/db`).
