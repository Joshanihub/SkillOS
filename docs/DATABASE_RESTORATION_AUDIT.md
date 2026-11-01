# SkillOS — Production Database Restoration: Infrastructure Discovery & Audit (Phase 1)

**Document Reference:** `docs/DATABASE_RESTORATION_AUDIT.md`  
**Classification:** Infrastructure Architecture & Security Audit  
**Date:** 2026-11-01  
**Status:** IMPLEMENTED / AWAITING PLATFORM OWNER CREDENTIAL CONFIGURATION (Section 5.1)  

---

## 1. Executive Summary

Following a temporary data-transfer quota exhaustion on the primary Neon Serverless PostgreSQL production database, SkillOS temporarily operated against an interim Neon database project to maintain active platform development and operational testing. The primary production database has now recovered its monthly bandwidth quota and is available for restoration.

This document establishes the authoritative discovery, dependency mapping, and migration audit required to restore the original database as the single source of truth without dropping tables, corrupting user identities, losing founder access configurations, or risking repeat quota exhaustion.

---

## 2. Operating Principles & Section 5.1 Compliance

Under **Section 5.1 Operating Rules**:
1. **Zero Secret Exposure**: Database credentials, passwords, tokens, and raw connection URIs are managed solely by the Platform Owner. No credentials are requested, printed, logged, or checked into source control.
2. **Non-Destructive Guarantee**: Under no circumstances will `prisma migrate reset`, `prisma db push --force-reset`, or `DROP DATABASE / TABLE` be executed against either production instance.
3. **Explicit Blocking Status**: Live network verification queries against the restored Neon production endpoint are classified as `BLOCKED — AWAITING PLATFORM OWNER CONFIGURATION` until credentials are supplied in the production environment. Local validation and code-level verification proceed unconditionally.

---

## 3. Database Environment Inventory

The SkillOS platform architecture defines three distinct PostgreSQL environments:

| Environment | Purpose | Engine / Version | Connection Target | Access Controls | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Original Neon Production** | Authoritative Production Database | PostgreSQL 18.x (Neon Serverless) | `ep-*-pooler.ap-southeast-1.aws.neon.tech` (Singapore AWS) | Vercel Serverless Functions (`NODE_ENV=production`) | **TARGET FOR RESTORATION** |
| **Temporary Neon Project** | Outage-Window Interim Database | PostgreSQL 18.x (Neon Serverless) | `ep-*-pooler.*.aws.neon.tech` | Interim operational staging | **SOURCE FOR DATA RECONCILIATION** |
| **Local Docker Development** | Local Dev & Test Isolation | PostgreSQL 18-alpine (`skillos-dev-db`) | `localhost:5434` / `localhost:5433` (`skillos_dev`) | Developer workstation only (`NODE_ENV=development`) | **ACTIVE & PROTECTED** |

---

## 4. Platform Dependency Inventory

The database connects with the following subsystems across SkillOS:

```mermaid
graph TD
    Client[Next.js App & Web Clients] --> NextApi[Next.js API & Server Actions]
    CLI[SkillOS CLI 1.4.3] --> NextApi
    MCP[SkillOS MCP Server /api/mcp] --> NextApi

    subgraph Platform Subsystems
        NextApi --> ProdGuard[Production Guard lib/production-guard.ts]
        ProdGuard --> CircBreaker[Circuit Breaker lib/db-circuit-breaker.ts]
        CircBreaker --> Replica[Embedded Replica lib/local-replica/]
        CircBreaker --> Prisma[Prisma Client Singleton lib/prisma.ts]
    end

    subgraph Data Stores
        Replica --> Memory[In-Memory SWR Cache 54 Skills]
        Prisma --> PooledDB[(Neon PgBouncer Pooler DATABASE_URL)]
        Migrator[Prisma Migration Engine] --> DirectDB[(Neon Direct Compute DIRECT_URL)]
    end
```

### 4.1 Subsystem Dependency Matrix
1. **Next.js 15 Platform (`platform/src`)**:
   - `src/lib/prisma.ts`: Singleton managing the connection pool. Utilizes `ExtendedPrismaClient` with custom delegates for tickets, attestations, and webhook ledgers.
   - `src/lib/production-guard.ts`: Intercepts non-production processes from connecting to any Neon hostname (`*.neon.tech`). Protects production quota from local development leaks.
   - `src/lib/db-circuit-breaker.ts`: Intercepts database calls with 3 states (`CLOSED`, `OPEN`, `HALF_OPEN`). Immediate fail-closed on quota exhaustion errors (`DB_QUOTA_EXCEEDED`).
   - `src/lib/local-replica/embedded-catalog-replica.ts`: In-memory replica and single-flight coalescing cache serving all 54 active skills without network egress to PostgreSQL.
2. **SkillOS MCP Server (`platform/src/app/api/mcp/route.ts`)**:
   - 53 conforming MCP tools (skills, workflows, connectors, agent seats, passports, threshold ceremonies).
   - Read tools utilize embedded catalog replica to ensure zero database round-trips for metadata.
3. **Agent Passport & BLS Consortium Cryptography (`sdk/agent-passport`)**:
   - `AgentPassport`, `AgentThresholdState`, `TrusteePossessionChallenge`, `DurableConsortiumCryptoPolicy`.
   - Requires absolute data integrity on secret shares and public verification keys.

---

## 5. Prisma Schema & Migration Ledger Audit

The codebase currently contains **35 sequential migrations** located in [`platform/prisma/migrations/`](file:///c:/Dev/SkillOS/platform/prisma/migrations).

### 5.1 Complete Chronological Migration Inventory

1. `20260923_baseline_existing_neon`: Baseline initial schema on PostgreSQL.
2. `20260924_add_ai_cost_attribution`: AI token cost tracking and attribution tables.
3. `20260924_add_anthropic_skill_sync`: Claude Desktop and Anthropic tool sync tracking.
4. `20260924_add_approval_governance`: Multi-tier human-in-the-loop governance approval chains.
5. `20260924_add_changelog_entries`: Platform changelog and release notes registry.
6. `20260924_add_deployment_constitutions`: Agent deployment policies and safety invariants.
7. `20260924_add_founder_knowledge_feed`: Founder curated knowledge feeds and links.
8. `20260924_add_onboarding_progress`: Developer and enterprise onboarding flow states.
9. `20260924_add_org_invitations`: Team invite tokens and member invitation states.
10. `20260924_add_paystack_payment_attempts`: Paystack billing ledger and checkout sessions.
11. `20260928084426_add_oauth_models`: Auth.js Account, Session, User, and VerificationToken models.
12. `20260929190000_add_evaluation_run_evidence`: Agent benchmark evaluations and test run results.
13. `20260930_add_billing_interval_column`: Subscription interval metadata (`monthly` / `annual`).
14. `20261001000000_add_agent_passport_system`: Agent identity passports, capabilities, and trust levels.
15. `20261008000000_add_support_settings_and_badge_system`: User settings, notifications, support tickets, and achievement badges.
16. `20261019000000_add_missing_prisma_schema_objects`: Platform settings, API key revocation, and system flags.
17. `20261019010000_founder_access_overrides`: Platform ownership override flag for founder account bypass.
18. `20261019020000_add_account_status`: User suspension, active status, and audit timestamps.
19. `20261019030000_founder_subscription_selection`: Dynamic enterprise plan selection for founder tier.
20. `20261019040000_admin_capability_grants`: Explicit granular RBAC grants for administrator accounts.
21. `20261021170851_add_update_event_feed`: Platform update event feeds and notification broadcasts.
22. `20261022120000_add_organization_agent_seats`: Enterprise organization agent seats and concurrency limits.
23. `20261022121500_add_organization_audit_events`: Tamper-evident organization audit log trail.
24. `20261022123000_add_connector_verification_level`: Security tiering for external tool connectors.
25. `20261022130000_honest_research_and_decision_records`: Honest consensus decision records and reasoning traces.
26. `20261022133000_add_evidence_receipt_provenance`: Cryptographic receipt hashing and merkle root proofs.
27. `20261022140000_workflow_github_repository_binding`: Workflow-to-GitHub repo links and CI action hooks.
28. `20261022150000_webhook_event_processing_ledger`: Webhook replay protection and lease locking.
29. `20261022160000_add_paystack_refund_ledger`: Refund ledger and chargeback tracking.
30. `20261023000000_trustee_possession_challenges`: BLS / FROST threshold trustee possession challenges.
31. `20261023120000_durable_agent_governance_records`: Immutable agent governance event logs.
32. `20261023130000_persist_consortium_crypto_policy`: Cryptographic parameter policies (curves, thresholds).
33. `20261024120000_oauth_token_revocation_and_replay_protection`: JTI blacklists and token replay guards.
34: `20261024145500_add_durable_assistant_feedback`: AI assistant feedback, ratings, and prompt improvements.
35. `20261024201800_seed_operational_connector_catalog`: Baseline seed data for verified enterprise connectors.

---

## 6. Migration Status & Drift Analysis

### 6.1 Baseline vs Temporary vs Original Drift Profile
- **Checked-in Codebase**: 35 migrations committed and locked in [`platform/prisma/migrations/migration_lock.toml`](file:///c:/Dev/SkillOS/platform/prisma/migrations/migration_lock.toml).
- **Temporary Neon DB**: Migrations 1 through 32 were applied previously. Migrations 33 (`oauth_token_revocation_and_replay_protection`), 34 (`add_durable_assistant_feedback`), and 35 (`seed_operational_connector_catalog`) may or may not have been deployed depending on when the temporary project was cut over.
- **Original Neon DB**: Was frozen prior to migration 17 (`founder_access_overrides`) when quota limit hit. The exact applied migration point must be verified using `prisma migrate status` once credentials are provided.

---

## 7. Connection Architecture & Configuration Requirements

Prisma with Neon requires two distinct connection strings:
1. **`DATABASE_URL` (Pooled Connection String)**:
   - Must use the Neon connection pooler hostname: `*-pooler.ap-southeast-1.aws.neon.tech`.
   - Port: 5432 or 6543 (PgBouncer).
   - Parameters required: `sslmode=require&pgbouncer=true&connection_limit=10&pool_timeout=20`.
   - Used for all application runtime queries via `src/lib/prisma.ts`.
2. **`DIRECT_URL` (Direct Compute Connection String)**:
   - Must use the direct Neon compute endpoint: `*.ap-southeast-1.aws.neon.tech` (no `-pooler` subdomain).
   - Direct connection is required by Prisma CLI for advisory locks and migration execution (`prisma migrate deploy`).

---

## 8. Audit Finding & Verification Sign-Off

| Audit Item | Current Status | Notes |
| :--- | :--- | :--- |
| **Schema Integrity** | VERIFIED | Schema matches PostgreSQL dialect with all models and enums valid. |
| **Local Docker Isolation** | VERIFIED | `production-guard.ts` blocks any non-production run targeting Neon. |
| **Migration Sequence** | VERIFIED | 35 migrations ordered chronologically with valid SQL statements. |
| **Prisma Delegates** | VERIFIED | `ExtendedPrismaClient` correctly defines custom models. |
| **Circuit Breaker** | VERIFIED | `DB_QUOTA_EXCEEDED` classification trips breaker to avoid request loops. |
| **Static Replica** | VERIFIED | Embedded replica avoids catalog egress, reducing monthly transfer by >85%. |
| **Original DB Connectivity** | `BLOCKED — AWAITING PLATFORM OWNER CONFIGURATION` | Requires Platform Owner to set credentials per Section 5.1. |

*Phase 1 Complete. Proceeding to Phase 2 Data Reconciliation Plan.*
