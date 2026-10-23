CREATE TABLE "agent_kill_switch_orders" (
  "orderId" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "initiatedBy" TEXT NOT NULL,
  "consortiumId" TEXT,
  "tenantId" TEXT,
  "status" TEXT NOT NULL,
  "consensusRequired" BOOLEAN NOT NULL DEFAULT FALSE,
  "threshold" INTEGER NOT NULL DEFAULT 0,
  "totalTrustees" INTEGER NOT NULL DEFAULT 0,
  "eligibleTrusteeDids" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "proposalExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "activatedAt" TIMESTAMP(3),
  "deactivatedAt" TIMESTAMP(3),
  CONSTRAINT "agent_kill_switch_orders_pkey" PRIMARY KEY ("orderId"),
  CONSTRAINT "agent_kill_switch_orders_scope_check"
    CHECK ("scope" IN ('GLOBAL', 'CAPABILITY', 'AGENT', 'TENANT')),
  CONSTRAINT "agent_kill_switch_orders_status_check"
    CHECK ("status" IN ('PENDING_CONSENSUS', 'ACTIVE', 'DEACTIVATION_SCHEDULED', 'DEACTIVATED', 'EXPIRED')),
  CONSTRAINT "agent_kill_switch_orders_threshold_check"
    CHECK ("threshold" >= 0 AND "totalTrustees" >= "threshold"),
  CONSTRAINT "agent_kill_switch_orders_target_check"
    CHECK (length("target") > 0)
);

CREATE INDEX "agent_kill_switch_orders_status_proposalExpiresAt_idx"
  ON "agent_kill_switch_orders"("status", "proposalExpiresAt");
CREATE INDEX "agent_kill_switch_orders_scope_target_status_idx"
  ON "agent_kill_switch_orders"("scope", "target", "status");
CREATE INDEX "agent_kill_switch_orders_tenantId_status_idx"
  ON "agent_kill_switch_orders"("tenantId", "status");
CREATE INDEX "agent_kill_switch_orders_consortiumId_status_idx"
  ON "agent_kill_switch_orders"("consortiumId", "status");

CREATE TABLE "agent_kill_switch_activation_votes" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "trusteeDid" TEXT NOT NULL,
  "signature" VARCHAR(128) NOT NULL,
  "publicKeyFingerprint" VARCHAR(64) NOT NULL,
  "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_kill_switch_activation_votes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_kill_switch_activation_votes_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "agent_kill_switch_orders"("orderId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_kill_switch_activation_votes_orderId_trusteeDid_key"
    UNIQUE ("orderId", "trusteeDid")
);
CREATE INDEX "agent_kill_switch_activation_votes_orderId_signedAt_idx"
  ON "agent_kill_switch_activation_votes"("orderId", "signedAt");

CREATE TABLE "agent_kill_switch_deactivation_proposals" (
  "proposalId" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "initiatedBy" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING_CONSENSUS',
  "threshold" INTEGER NOT NULL,
  "totalTrustees" INTEGER NOT NULL,
  "eligibleTrusteeDids" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "timelockSeconds" INTEGER NOT NULL DEFAULT 0,
  "approvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_kill_switch_deactivation_proposals_pkey" PRIMARY KEY ("proposalId"),
  CONSTRAINT "agent_kill_switch_deactivation_proposals_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "agent_kill_switch_orders"("orderId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_kill_switch_deactivation_proposals_threshold_check"
    CHECK ("threshold" > 0 AND "totalTrustees" >= "threshold"),
  CONSTRAINT "agent_kill_switch_deactivation_proposals_status_check"
    CHECK ("status" IN ('PENDING_CONSENSUS', 'APPROVED', 'REJECTED', 'EXPIRED'))
);
CREATE INDEX "agent_kill_switch_deactivation_proposals_orderId_status_idx"
  ON "agent_kill_switch_deactivation_proposals"("orderId", "status");
CREATE INDEX "agent_kill_switch_deactivation_proposals_status_expiresAt_idx"
  ON "agent_kill_switch_deactivation_proposals"("status", "expiresAt");

CREATE TABLE "agent_kill_switch_deactivation_votes" (
  "id" TEXT NOT NULL,
  "proposalId" TEXT NOT NULL,
  "trusteeDid" TEXT NOT NULL,
  "signature" VARCHAR(128) NOT NULL,
  "publicKeyFingerprint" VARCHAR(64) NOT NULL,
  "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_kill_switch_deactivation_votes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_kill_switch_deactivation_votes_proposalId_fkey"
    FOREIGN KEY ("proposalId") REFERENCES "agent_kill_switch_deactivation_proposals"("proposalId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_kill_switch_deactivation_votes_proposalId_trusteeDid_key"
    UNIQUE ("proposalId", "trusteeDid")
);
CREATE INDEX "agent_kill_switch_deactivation_votes_proposalId_signedAt_idx"
  ON "agent_kill_switch_deactivation_votes"("proposalId", "signedAt");

CREATE TABLE "agent_governance_quorum_proposals" (
  "proposalId" TEXT NOT NULL,
  "consortiumId" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "intent" TEXT NOT NULL,
  "requiredSignatures" INTEGER NOT NULL,
  "trusteeCount" INTEGER NOT NULL,
  "eligibleTrusteeDids" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdBy" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_governance_quorum_proposals_pkey" PRIMARY KEY ("proposalId"),
  CONSTRAINT "agent_governance_quorum_proposals_threshold_check"
    CHECK ("requiredSignatures" > 0 AND "trusteeCount" >= "requiredSignatures"),
  CONSTRAINT "agent_governance_quorum_proposals_status_check"
    CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'))
);
CREATE INDEX "agent_governance_quorum_proposals_consortiumId_status_createdAt_idx"
  ON "agent_governance_quorum_proposals"("consortiumId", "status", "createdAt");
CREATE INDEX "agent_governance_quorum_proposals_status_expiresAt_idx"
  ON "agent_governance_quorum_proposals"("status", "expiresAt");

CREATE TABLE "agent_governance_quorum_votes" (
  "id" TEXT NOT NULL,
  "proposalId" TEXT NOT NULL,
  "trusteeDid" TEXT NOT NULL,
  "signature" VARCHAR(128) NOT NULL,
  "publicKeyFingerprint" VARCHAR(64) NOT NULL,
  "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_governance_quorum_votes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_governance_quorum_votes_proposalId_fkey"
    FOREIGN KEY ("proposalId") REFERENCES "agent_governance_quorum_proposals"("proposalId")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "agent_governance_quorum_votes_proposalId_trusteeDid_key"
    UNIQUE ("proposalId", "trusteeDid")
);
CREATE INDEX "agent_governance_quorum_votes_proposalId_signedAt_idx"
  ON "agent_governance_quorum_votes"("proposalId", "signedAt");
