-- CreateTable: Ed25519 Keypairs for signing
CREATE TABLE "Ed25519KeyPair" (
    "id" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "privateKey" BYTEA NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "purpose" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "rotatedAt" TIMESTAMP(3),
    "rotatedToKeyId" TEXT,

    CONSTRAINT "Ed25519KeyPair_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Agent Registration
CREATE TABLE "AgentRegistration" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "ownerId" TEXT,
    "description" TEXT,
    "capabilities" TEXT[],
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "isSuspended" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Agent Passports
CREATE TABLE "AgentPassport" (
    "id" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "notBefore" TIMESTAMP(3),
    "agentId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "capabilities" TEXT[],
    "resources" TEXT[],
    "constraints" JSONB NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "policyName" TEXT,
    "parentPassportId" TEXT,
    "delegationDepth" INTEGER NOT NULL DEFAULT 0,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "revokedAt" TIMESTAMP(3),
    "revocationReason" TEXT,
    "revocationEpoch" INTEGER,
    "issuerContext" TEXT,
    "requestIp" TEXT,
    "userAgent" TEXT,
    "tags" TEXT[],
    "signingKeyId" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "usageCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AgentPassport_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Policy Bundles
CREATE TABLE "PolicyBundle" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "allowedCapabilities" TEXT[],
    "deniedCapabilities" TEXT[],
    "requiresApproval" TEXT[],
    "constraints" JSONB NOT NULL,
    "policyHash" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "orgId" TEXT,
    "category" TEXT NOT NULL,
    "tags" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDeprecated" BOOLEAN NOT NULL DEFAULT false,
    "deprecationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,

    CONSTRAINT "PolicyBundle_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Policy Decisions
CREATE TABLE "PolicyDecision" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "passportId" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "context" JSONB,
    "decision" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "policyBundleId" TEXT,
    "policyHash" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "grantId" TEXT,
    "grantType" TEXT,
    "grantExpiresAt" TIMESTAMP(3),
    "grantRemainingUses" INTEGER,
    "grantSignature" TEXT,
    "approvalRequestId" TEXT,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PolicyDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Evidence Receipts
CREATE TABLE "EvidenceReceipt" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "passportId" TEXT NOT NULL,
    "policyHash" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "requestMethod" TEXT,
    "requestPath" TEXT,
    "modelId" TEXT,
    "modelProvider" TEXT,
    "modelConfigHash" TEXT,
    "resultArtifactHash" TEXT,
    "resultSize" INTEGER,
    "approvalId" TEXT,
    "outcome" TEXT NOT NULL,
    "outcomeReason" TEXT,
    "errorCode" TEXT,
    "costCurrency" TEXT,
    "costAmount" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL,
    "durationMs" INTEGER,
    "signingKeyId" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvidenceReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Policy Approval Request extension
CREATE TABLE "PolicyApprovalRequest" (
    "id" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "passportJti" TEXT NOT NULL,

    CONSTRAINT "PolicyApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Ed25519KeyPair_keyId_key" ON "Ed25519KeyPair"("keyId");
CREATE INDEX "Ed25519KeyPair_keyId_isActive_idx" ON "Ed25519KeyPair"("keyId", "isActive");
CREATE INDEX "Ed25519KeyPair_purpose_isActive_idx" ON "Ed25519KeyPair"("purpose", "isActive");

CREATE UNIQUE INDEX "AgentRegistration_agentId_key" ON "AgentRegistration"("agentId");
CREATE INDEX "AgentRegistration_platform_isApproved_idx" ON "AgentRegistration"("platform", "isApproved");
CREATE INDEX "AgentRegistration_ownerId_idx" ON "AgentRegistration"("ownerId");

CREATE UNIQUE INDEX "AgentPassport_jti_key" ON "AgentPassport"("jti");
CREATE INDEX "AgentPassport_jti_idx" ON "AgentPassport"("jti");
CREATE INDEX "AgentPassport_issuer_subject_idx" ON "AgentPassport"("issuer", "subject");
CREATE INDEX "AgentPassport_agentId_idx" ON "AgentPassport"("agentId");
CREATE INDEX "AgentPassport_expiresAt_isRevoked_idx" ON "AgentPassport"("expiresAt", "isRevoked");
CREATE INDEX "AgentPassport_parentPassportId_idx" ON "AgentPassport"("parentPassportId");
CREATE INDEX "AgentPassport_isRevoked_expiresAt_idx" ON "AgentPassport"("isRevoked", "expiresAt");

CREATE UNIQUE INDEX "PolicyBundle_policyHash_key" ON "PolicyBundle"("policyHash");
CREATE INDEX "PolicyBundle_name_version_idx" ON "PolicyBundle"("name", "version");
CREATE INDEX "PolicyBundle_policyHash_idx" ON "PolicyBundle"("policyHash");
CREATE INDEX "PolicyBundle_orgId_isActive_idx" ON "PolicyBundle"("orgId", "isActive");
CREATE INDEX "PolicyBundle_category_isPublic_idx" ON "PolicyBundle"("category", "isPublic");

CREATE UNIQUE INDEX "PolicyDecision_decisionId_key" ON "PolicyDecision"("decisionId");
CREATE UNIQUE INDEX "PolicyDecision_grantId_key" ON "PolicyDecision"("grantId");
CREATE UNIQUE INDEX "PolicyDecision_approvalRequestId_key" ON "PolicyDecision"("approvalRequestId");
CREATE INDEX "PolicyDecision_passportId_idx" ON "PolicyDecision"("passportId");
CREATE INDEX "PolicyDecision_capability_resource_idx" ON "PolicyDecision"("capability", "resource");
CREATE INDEX "PolicyDecision_decision_decidedAt_idx" ON "PolicyDecision"("decision", "decidedAt");
CREATE INDEX "PolicyDecision_grantId_idx" ON "PolicyDecision"("grantId");

CREATE UNIQUE INDEX "EvidenceReceipt_receiptId_key" ON "EvidenceReceipt"("receiptId");
CREATE INDEX "EvidenceReceipt_decisionId_idx" ON "EvidenceReceipt"("decisionId");
CREATE INDEX "EvidenceReceipt_passportId_idx" ON "EvidenceReceipt"("passportId");
CREATE INDEX "EvidenceReceipt_capability_resource_idx" ON "EvidenceReceipt"("capability", "resource");
CREATE INDEX "EvidenceReceipt_outcome_startedAt_idx" ON "EvidenceReceipt"("outcome", "startedAt");
CREATE INDEX "EvidenceReceipt_modelProvider_idx" ON "EvidenceReceipt"("modelProvider");
CREATE INDEX "EvidenceReceipt_costCurrency_startedAt_idx" ON "EvidenceReceipt"("costCurrency", "startedAt");

CREATE UNIQUE INDEX "PolicyApprovalRequest_id_key" ON "PolicyApprovalRequest"("id");

-- AddForeignKey
ALTER TABLE "AgentRegistration" ADD CONSTRAINT "AgentRegistration_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AgentPassport" ADD CONSTRAINT "AgentPassport_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentRegistration"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentPassport" ADD CONSTRAINT "AgentPassport_parentPassportId_fkey" FOREIGN KEY ("parentPassportId") REFERENCES "AgentPassport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AgentPassport" ADD CONSTRAINT "AgentPassport_signingKeyId_fkey" FOREIGN KEY ("signingKeyId") REFERENCES "Ed25519KeyPair"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PolicyDecision" ADD CONSTRAINT "PolicyDecision_passportId_fkey" FOREIGN KEY ("passportId") REFERENCES "AgentPassport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PolicyDecision" ADD CONSTRAINT "PolicyDecision_policyBundleId_fkey" FOREIGN KEY ("policyBundleId") REFERENCES "PolicyBundle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PolicyDecision" ADD CONSTRAINT "PolicyDecision_approvalRequestId_fkey" FOREIGN KEY ("approvalRequestId") REFERENCES "ApprovalRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "EvidenceReceipt" ADD CONSTRAINT "EvidenceReceipt_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "PolicyDecision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvidenceReceipt" ADD CONSTRAINT "EvidenceReceipt_passportId_fkey" FOREIGN KEY ("passportId") REFERENCES "AgentPassport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvidenceReceipt" ADD CONSTRAINT "EvidenceReceipt_signingKeyId_fkey" FOREIGN KEY ("signingKeyId") REFERENCES "Ed25519KeyPair"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EvidenceReceipt" ADD CONSTRAINT "EvidenceReceipt_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "ApprovalRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PolicyApprovalRequest" ADD CONSTRAINT "PolicyApprovalRequest_id_fkey" FOREIGN KEY ("id") REFERENCES "ApprovalRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
