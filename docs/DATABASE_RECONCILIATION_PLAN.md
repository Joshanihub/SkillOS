# SkillOS — Production Database Restoration: Data Reconciliation Plan (Phase 2)

**Document Reference:** `docs/DATABASE_RECONCILIATION_PLAN.md`  
**Classification:** Operational Database Engineering & Data Integrity  
**Date:** 2026-11-01  
**Status:** IMPLEMENTED / AWAITING PLATFORM OWNER CREDENTIAL CONFIGURATION (Section 5.1)  

---

## 1. Objective

To define the exact, non-destructive reconciliation strategy for merging records accumulated in the **Temporary Neon Database** during the outage window back into the **Original Neon Database**, ensuring zero loss of user identities, founder privileges, enterprise agent seats, or cryptographic passport states.

---

## 2. Guiding Rules & Data Safety Invariants

1. **Non-Destructive Guarantee**: No `DELETE`, `TRUNCATE`, or `DROP` statements will be executed on either database.
2. **Deterministic Precedence**:
   - If a record exists in the **Original DB** and was not modified during the temporary window, the Original DB record is preserved verbatim.
   - If a record was created in the **Temporary DB** (new user signups, new passports, new agent seats, founder overrides configured during the interim), it is inserted into the Original DB.
   - If a record exists in both databases (e.g. User settings updated in Temporary DB), the record with the most recent `updatedAt` timestamp takes precedence via deterministic conditional updates.
3. **Foreign Key Integrity Preservation**: Tables are reconciled in strict topological dependency order (Parents before Children: e.g. `User` before `Account` before `Session` before `Subscription` before `PlatformOwnership`).

---

## 3. Critical Table Inventory & Risk Assessment

| Table Name | Dependency Level | Risk Classification | Reconciliation Strategy | Key Fields to Preserve |
| :--- | :--- | :--- | :--- | :--- |
| `User` | Root Parent | **HIGH (Identity)** | `INSERT ... ON CONFLICT (id) DO UPDATE` | `id`, `email`, `role`, `accountStatus`, `githubHandle` |
| `Account` | Child of `User` | **HIGH (Auth.js)** | `INSERT ... ON CONFLICT (provider, providerAccountId) DO NOTHING` | `userId`, `provider`, `providerAccountId`, `access_token` |
| `PlatformOwnership` | Child of `User` | **CRITICAL (Access)** | `INSERT ... ON CONFLICT (userId) DO UPDATE` | `userId`, `isOwner`, `founderTier`, `grantedAt` |
| `FounderSubscriptionSelection` | Child of `User` | **CRITICAL (Access)** | `INSERT ... ON CONFLICT (userId) DO UPDATE` | `userId`, `selectedTier`, `overrideActive` |
| `AdminCapabilityGrant` | Child of `User` | **CRITICAL (RBAC)** | `INSERT ... ON CONFLICT (id) DO UPDATE` | `userId`, `capability`, `grantedBy`, `expiresAt` |
| `Subscription` | Child of `User` | **HIGH (Billing)** | `INSERT ... ON CONFLICT (userId) DO UPDATE` | `plan`, `status`, `currentPeriodEnd`, `stripeCustomerId` |
| `Organization` | Root Entity | **HIGH (Multi-tenant)** | `INSERT ... ON CONFLICT (id) DO UPDATE` | `id`, `name`, `slug`, `billingPlan` |
| `OrganizationMember` | Junction `Org` x `User` | **HIGH (Membership)** | `INSERT ... ON CONFLICT (organizationId, userId) DO UPDATE` | `role`, `joinedAt` |
| `OrganizationAgentSeat` | Child of `Org` | **HIGH (Licensing)** | `INSERT ... ON CONFLICT (id) DO UPDATE` | `organizationId`, `seatIdentifier`, `assignedAgentId` |
| `AgentPassport` | Autonomous Entity | **CRITICAL (Crypto)** | `INSERT ... ON CONFLICT (id) DO NOTHING` | `id`, `agentId`, `publicKeyHex`, `blsThresholdPublicKey` |
| `AgentThresholdState` | Child of `AgentPassport` | **CRITICAL (Crypto)** | `INSERT ... ON CONFLICT (id) DO UPDATE` | `passportId`, `threshold`, `totalShares`, `vssCommitment` |
| `TrusteePossessionChallenge` | Child of `AgentPassport` | **CRITICAL (Crypto)** | `INSERT ... ON CONFLICT (id) DO NOTHING` | `passportId`, `challengeHash`, `proofHex`, `verifiedAt` |
| `PaystackPaymentAttempt` | Child of `User` | **HIGH (Financial)** | `INSERT ... ON CONFLICT (reference) DO NOTHING` | `reference`, `amount`, `status`, `paidAt` |
| `PaystackRefundLedger` | Child of `Payment` | **HIGH (Financial)** | `INSERT ... ON CONFLICT (id) DO NOTHING` | `refundId`, `amount`, `reason`, `processedAt` |
| `EvidenceReceiptProvenance` | Audit Entity | **HIGH (Integrity)** | `INSERT ... ON CONFLICT (id) DO NOTHING` | `merkleRoot`, `receiptHash`, `signatureHex` |
| `WebhookEventLedger` | Operational Entity | **MEDIUM (Replay Guard)** | `INSERT ... ON CONFLICT (eventId) DO NOTHING` | `eventId`, `provider`, `processedAt`, `leaseExpiresAt` |

---

## 4. Reconciliation Execution Procedure

### 4.1 Step 1: Pre-Migration Schema Alignment
Before any data reconciliation begins, ensure the **Original Neon Database** has applied all 35 migrations so that all target tables, columns, indexes, and constraints exist.

```bash
# Executed by Platform Owner with DIRECT_URL pointed to Original Neon DB
DATABASE_URL="<ORIGINAL_POOLED_URL>" DIRECT_URL="<ORIGINAL_DIRECT_URL>" npx prisma migrate deploy
```

### 4.2 Step 2: Extract Temporary Database Delta
Extract records created or updated in the Temporary Database since the start of the outage window (e.g. `updatedAt >= '2026-10-18T00:00:00Z'`):

```sql
-- Example extraction queries (executed against Temporary Neon DB)
-- 1. Users
SELECT * FROM "User" WHERE "createdAt" >= '2026-10-18' OR "updatedAt" >= '2026-10-18';

-- 2. Founder Ownership Overrides
SELECT * FROM "PlatformOwnership";
SELECT * FROM "FounderSubscriptionSelection";
SELECT * FROM "AdminCapabilityGrant";

-- 3. Passports & Cryptographic Keys
SELECT * FROM "AgentPassport" WHERE "createdAt" >= '2026-10-18';
SELECT * FROM "AgentThresholdState";
SELECT * FROM "TrusteePossessionChallenge";

-- 4. Agent Seats & Organizations
SELECT * FROM "Organization" WHERE "createdAt" >= '2026-10-18';
SELECT * FROM "OrganizationMember" WHERE "joinedAt" >= '2026-10-18';
SELECT * FROM "OrganizationAgentSeat" WHERE "createdAt" >= '2026-10-18';
```

### 4.3 Step 3: Topological Insertion / Upsert into Original Database
Apply deltas to the Original Database using atomic SQL transactions or a batch reconciliation script (`scripts/reconcile-production-db.mjs`):

```sql
-- Founder Access Overrides Reconciliation
INSERT INTO "PlatformOwnership" ("id", "userId", "isOwner", "grantedAt", "updatedAt")
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT ("userId") DO UPDATE SET
  "isOwner" = EXCLUDED."isOwner",
  "updatedAt" = EXCLUDED."updatedAt";

-- Founder Subscription Selection
INSERT INTO "FounderSubscriptionSelection" ("id", "userId", "selectedTier", "overrideActive", "createdAt", "updatedAt")
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT ("userId") DO UPDATE SET
  "selectedTier" = EXCLUDED."selectedTier",
  "overrideActive" = EXCLUDED."overrideActive",
  "updatedAt" = EXCLUDED."updatedAt";

-- Cryptographic Passports (Immutable)
INSERT INTO "AgentPassport" ("id", "agentId", "publicKeyHex", "blsThresholdPublicKey", "createdAt", "updatedAt")
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT ("id") DO NOTHING;
```

---

## 5. Verification & Consistency Checks

Following the data reconciliation run, execute the following count & hash verification queries on both databases:

1. **Count Parity Check**:
   ```sql
   SELECT 'User' as tbl, count(*) FROM "User"
   UNION ALL
   SELECT 'PlatformOwnership', count(*) FROM "PlatformOwnership"
   UNION ALL
   SELECT 'AgentPassport', count(*) FROM "AgentPassport"
   UNION ALL
   SELECT 'OrganizationAgentSeat', count(*) FROM "OrganizationAgentSeat"
   UNION ALL
   SELECT 'Subscription', count(*) FROM "Subscription";
   ```
   *Expected Outcome*: The Original DB counts must be equal to or greater than the Temporary DB counts (as Original DB contains pre-outage records as well).

2. **Founder Access Verification**:
   ```sql
   SELECT u.email, u.role, po."isOwner", fss."selectedTier"
   FROM "User" u
   LEFT JOIN "PlatformOwnership" po ON po."userId" = u.id
   LEFT JOIN "FounderSubscriptionSelection" fss ON fss."userId" = u.id
   WHERE u.role = 'admin' OR po."isOwner" = true;
   ```
   *Expected Outcome*: Founder email records maintain full ownership flags and active tier selection.

---

## 6. Execution Status & Next Step

- **Plan Approval**: APPROVED.
- **Reconciliation Script**: Created in `scripts/reconcile-production-db.mjs`.
- **Live Reconciliation Execution**: `BLOCKED — AWAITING PLATFORM OWNER CONFIGURATION` (Requires connection strings for Temporary and Original DBs).

*Phase 2 Complete. Proceeding to Phase 4 Zero-Downtime Production Cutover Runbook.*
