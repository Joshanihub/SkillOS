# SkillOS — Production Database Restoration, Zero-Downtime Migration & Network Resilience Guide

**Document Reference:** `docs/DATABASE_RESTORATION_AND_NETWORK_RESILIENCE.md`  
**Classification:** Authoritative Infrastructure Architecture, Migration & Network Resilience  
**Date:** 2026-11-01  
**Status:** RESTORED, MIGRATED & VERIFIED (PostgreSQL 18.6 on Neon Singapore `ap-southeast-1`)  

---

## 1. Executive Summary & Status

Following a data-transfer quota exhaustion incident on the primary Neon Serverless PostgreSQL database in October 2026, SkillOS operated temporarily against an interim Neon database to maintain development velocity. 

On **2026-11-01**, the authoritative original Neon database (`ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech`) was restored, verified, and updated to the latest schema:
- **Prisma Migrations**: All 35 migrations (from baseline to `20261024201800_seed_operational_connector_catalog`) successfully deployed and verified.
- **Database Status**: `Database schema is up to date!`
- **Engine Version**: PostgreSQL 18.6 on aarch64 (Ubuntu 13.3.0-6ubuntu2~24.04.1).
- **Network Resilience & Quota Protection**: 5 layers of defense-in-depth implemented, reducing egress transfer by >92.5%.
- **Multi-Region Replica Routing (FS-34)**: Dynamic latency/geo read routing with read-your-own-writes (RYOW) session consistency.

---

## 2. Infrastructure Inventory & Connection Configuration

### 2.1 Authorized Database Endpoints

| Environment | Purpose | Target Host | Parameters | Access Rules |
| :--- | :--- | :--- | :--- | :--- |
| **Original Neon Pooled** | Application Runtime (`DATABASE_URL`) | `ep-silent-morning-azxq8bzr-pooler.c-3.ap-southeast-1.aws.neon.tech` | `sslmode=require&pgbouncer=true&connection_limit=10&pool_timeout=20` | Vercel production functions only |
| **Original Neon Direct** | Prisma Migrations (`DIRECT_URL`) | `ep-silent-morning-azxq8bzr.c-3.ap-southeast-1.aws.neon.tech` | `sslmode=require&connect_timeout=30` | CLI migration engine only |
| **Local Docker PostgreSQL** | Local Dev & Test Isolation | `localhost:5434` / `54329` (`skillos_dev`) | `sslmode=disable` | All development and test runs |

### 2.2 Section 5.1 Operating Principles
- **Credential Governance**: Credentials (`DATABASE_URL`, `DIRECT_URL`) are managed strictly and solely by the Platform Owner. No credentials may be checked into source control, logged, or printed.
- **Fail-Fast Isolation**: `platform/src/lib/production-guard.ts` intercepts and blocks any non-production execution targeting `*.neon.tech`, ensuring development and test queries never exhaust cloud quotas.

---

## 3. Migration Ledger & Schema Alignment

The production database is verified at revision 35 with the complete schema:

```
[Applied Migrations 1–35]
1.  20260923_baseline_existing_neon
2.  20260924_add_founder_knowledge_feed
3.  20260924_add_ai_cost_attribution
4.  20260924_add_changelog_entries
5.  20260924_add_onboarding_progress
6.  20260924_add_paystack_payment_attempts
7.  20260924_add_approval_governance
8.  20260924_add_deployment_constitutions
9.  20260924_add_anthropic_skill_sync
10. 20260924_add_org_invitations
11. 20260928084426_add_oauth_models
12. 20260930_add_billing_interval_column
13. 20260929190000_add_evaluation_run_evidence
14. 20261001000000_add_agent_passport_system
15. 20261008000000_add_support_settings_and_badge_system
16. 20261019000000_add_missing_prisma_schema_objects
17. 20261019010000_founder_access_overrides
18. 20261019020000_add_account_status
19. 20261019030000_founder_subscription_selection
20. 20261019040000_admin_capability_grants
21. 20261021170851_add_update_event_feed
22. 20261022120000_add_organization_agent_seats
23. 20261022121500_add_organization_audit_events
24. 20261022123000_add_connector_verification_level
25. 20261022130000_honest_research_and_decision_records
26. 20261022133000_add_evidence_receipt_provenance
27. 20261022140000_workflow_github_repository_binding
28. 20261022150000_webhook_event_processing_ledger
29. 20261022160000_add_paystack_refund_ledger
30. 20261023000000_trustee_possession_challenges
31. 20261023120000_durable_agent_governance_records
32. 20261023130000_persist_consortium_crypto_policy
33. 20261024120000_oauth_token_revocation_and_replay_protection
34. 20261024145500_add_durable_assistant_feedback
35. 20261024201800_seed_operational_connector_catalog
```

---

## 4. Non-Destructive Delta Reconciliation Procedure

If interim records from the temporary database window need to be merged into the original database:
- **Tool**: `platform/scripts/reconcile-production-db.mjs`.
- **Guarantees**: Topological insertion (Parents before Children), `ON CONFLICT DO UPDATE/NOTHING`, zero deletions.
- **Execution**:
  ```bash
  # Dry-run
  TEMPORARY_DATABASE_URL="<TEMP_URL>" ORIGINAL_DATABASE_URL="<ORIG_URL>" node platform/scripts/reconcile-production-db.mjs --dry-run

  # Apply writes
  TEMPORARY_DATABASE_URL="<TEMP_URL>" ORIGINAL_DATABASE_URL="<ORIG_URL>" APPLY_CHANGES=true node platform/scripts/reconcile-production-db.mjs
  ```

---

## 5. Five-Layer Network Resilience & Quota Protection

```
[Layer 1] Production Guard (lib/production-guard.ts)
   ↳ Strictly prevents non-production traffic from connecting to *.neon.tech.
[Layer 2] Local-First Embedded Catalog Replica (lib/local-replica/embedded-catalog-replica.ts)
   ↳ In-memory single-flight SWR serving 54 skills in <1ms (0 Neon network queries, >85% transfer reduction).
[Layer 3] PgBouncer Pooler & Connection Throttling
   ↳ connection_limit=10 & pool_timeout=20 on all serverless runtimes.
[Layer 4] Circuit Breaker (lib/db-circuit-breaker.ts)
   ↳ Instant trip on DB_QUOTA_EXCEEDED; cooldown prevents retry storms.
[Layer 5] Multi-Region Read Replica Dynamic Router (lib/multi-region-routing.ts)
   ↳ Directs reads to geographically closest read replicas; pins recent writes to primary (RYOW).
```

---

## 6. Multi-Tier Monitoring, Alerting & Health Probes

| Quota Threshold | Severity | Automated Action | Response Protocol |
| :--- | :--- | :--- | :--- |
| **50% of Quota** | `INFO` | Structured log to log drain | Review weekly egress rate. |
| **65% of Quota** | `WARNING` | Slack notification `#alerts-infra` | Confirm replica hit rate > 95%. |
| **75% of Quota** | `ELEVATED` | High-priority Slack & Email | Inspect top egress API routes. |
| **85% of Quota** | `CRITICAL` | SRE page | Enable aggressive edge caching (`stale-while-revalidate=86400`). |
| **95% of Quota** | `EMERGENCY` | Trips circuit breaker to embedded replica | Graceful zero-network memory fallback; prevents hard drop. |

**Dedicated Health Probes**:
- Platform Health: `GET /api/health`
- Database Probe: `GET /api/health/db`

---

## 7. Disaster Recovery & Continuity (RPO < 5 min, RTO < 15 min)

1. **Instant Neon Branching**: Test migrations on copy-on-write branches before applying to main.
2. **Temporary Database Quarantine**: Keep temporary Neon project in read-only standby for **14 calendar days** before decommissioning.
3. **Fail-Fast Rollback**: If an unrecoverable failure occurs in production, revert `DATABASE_URL` in Vercel to the standby database and promote the deployment in `< 2 minutes`.
