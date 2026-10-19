-- CreateEnum
CREATE TYPE "ChangelogVisibility" AS ENUM ('PUBLIC', 'INTERNAL');

-- CreateEnum
CREATE TYPE "ChangelogSource" AS ENUM ('MANUAL', 'AUTO_SYNC');

-- AlterTable
ALTER TABLE "ChangelogEntry" ADD COLUMN     "source" "ChangelogSource" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "visibility" "ChangelogVisibility" NOT NULL DEFAULT 'PUBLIC';

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "pausedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "interval" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "taxRate" DECIMAL(65,30),
    "subtotal" INTEGER NOT NULL,
    "tax" INTEGER,
    "total" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'issued',
    "pdfUrl" TEXT,
    "emailSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageAddon" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "addonType" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "monthlyPriceUsd" DECIMAL(65,30) NOT NULL,
    "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deactivatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UsageAddon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpServerListing" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "repositoryUrl" TEXT,
    "installCommand" TEXT NOT NULL,
    "toolList" TEXT NOT NULL DEFAULT '[]',
    "scanResult" TEXT NOT NULL DEFAULT 'pending',
    "trustScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "installCount" INTEGER NOT NULL DEFAULT 0,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "quarantineReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpServerListing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationEvidence" (
    "id" TEXT NOT NULL,
    "skillName" TEXT NOT NULL,
    "evaluationType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "qualityScore" INTEGER,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedBy" TEXT NOT NULL DEFAULT 'system',
    "evidenceHash" TEXT NOT NULL,
    "modelUsed" TEXT,

    CONSTRAINT "EvaluationEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentSeat" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seatCode" TEXT NOT NULL,
    "skillName" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentSeat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentExecution" (
    "id" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "workflowId" TEXT,
    "runId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "input" JSONB,
    "output" JSONB,
    "logs" JSONB,
    "metadata" JSONB,
    "pausedReason" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "AgentExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerChunkAttestation" (
    "id" TEXT NOT NULL,
    "chunkId" TEXT NOT NULL,
    "epoch" INTEGER NOT NULL DEFAULT 1,
    "recordCount" INTEGER NOT NULL,
    "merkleRoot" TEXT NOT NULL,
    "storageUri" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "compressedByteSize" INTEGER NOT NULL,
    "firstStartedAt" TIMESTAMP(3) NOT NULL,
    "lastCompletedAt" TIMESTAMP(3) NOT NULL,
    "signature" TEXT NOT NULL,
    "signingKeyId" TEXT,
    "notaryAttestation" TEXT,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerChunkAttestation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consortium_policies" (
    "id" TEXT NOT NULL,
    "consortiumId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "activationThreshold" INTEGER NOT NULL DEFAULT 2,
    "deactivationThreshold" INTEGER NOT NULL DEFAULT 2,
    "totalTrustees" INTEGER NOT NULL DEFAULT 3,
    "activationWindowSeconds" INTEGER NOT NULL DEFAULT 3600,
    "deactivationWindowSeconds" INTEGER NOT NULL DEFAULT 3600,
    "deactivationTimelockSeconds" INTEGER NOT NULL DEFAULT 0,
    "updatedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consortium_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consortium_trustees" (
    "id" TEXT NOT NULL,
    "consortiumId" TEXT NOT NULL,
    "did" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "publicKeyHex" TEXT NOT NULL,
    "certFingerprint" TEXT,
    "contactEmail" TEXT,
    "expiresAt" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consortium_trustees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_event_ledger" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_event_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_reference_key" ON "Invoice"("reference");

-- CreateIndex
CREATE INDEX "Invoice_userId_createdAt_idx" ON "Invoice"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Invoice_reference_idx" ON "Invoice"("reference");

-- CreateIndex
CREATE INDEX "Invoice_status_idx" ON "Invoice"("status");

-- CreateIndex
CREATE INDEX "UsageAddon_subscriptionId_idx" ON "UsageAddon"("subscriptionId");

-- CreateIndex
CREATE INDEX "UsageAddon_addonType_idx" ON "UsageAddon"("addonType");

-- CreateIndex
CREATE UNIQUE INDEX "McpServerListing_name_key" ON "McpServerListing"("name");

-- CreateIndex
CREATE INDEX "McpServerListing_status_trustScore_idx" ON "McpServerListing"("status", "trustScore");

-- CreateIndex
CREATE INDEX "McpServerListing_authorId_idx" ON "McpServerListing"("authorId");

-- CreateIndex
CREATE INDEX "EvaluationEvidence_skillName_evaluationType_idx" ON "EvaluationEvidence"("skillName", "evaluationType");

-- CreateIndex
CREATE INDEX "EvaluationEvidence_status_collectedAt_idx" ON "EvaluationEvidence"("status", "collectedAt");

-- CreateIndex
CREATE INDEX "EvaluationEvidence_evidenceHash_idx" ON "EvaluationEvidence"("evidenceHash");

-- CreateIndex
CREATE INDEX "AgentSeat_userId_idx" ON "AgentSeat"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentSeat_userId_seatCode_key" ON "AgentSeat"("userId", "seatCode");

-- CreateIndex
CREATE INDEX "AgentExecution_agentId_status_idx" ON "AgentExecution"("agentId", "status");

-- CreateIndex
CREATE INDEX "AgentExecution_status_startedAt_idx" ON "AgentExecution"("status", "startedAt");

-- CreateIndex
CREATE INDEX "AgentExecution_workflowId_idx" ON "AgentExecution"("workflowId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerChunkAttestation_chunkId_key" ON "LedgerChunkAttestation"("chunkId");

-- CreateIndex
CREATE INDEX "LedgerChunkAttestation_archivedAt_idx" ON "LedgerChunkAttestation"("archivedAt");

-- CreateIndex
CREATE INDEX "LedgerChunkAttestation_firstStartedAt_lastCompletedAt_idx" ON "LedgerChunkAttestation"("firstStartedAt", "lastCompletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "consortium_policies_consortiumId_key" ON "consortium_policies"("consortiumId");

-- CreateIndex
CREATE INDEX "consortium_policies_consortiumId_idx" ON "consortium_policies"("consortiumId");

-- CreateIndex
CREATE INDEX "consortium_trustees_consortiumId_status_idx" ON "consortium_trustees"("consortiumId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "consortium_trustees_consortiumId_did_key" ON "consortium_trustees"("consortiumId", "did");

-- CreateIndex
CREATE INDEX "webhook_event_ledger_provider_processedAt_idx" ON "webhook_event_ledger"("provider", "processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_event_ledger_provider_eventId_key" ON "webhook_event_ledger"("provider", "eventId");

-- CreateIndex
CREATE INDEX "ChangelogEntry_visibility_idx" ON "ChangelogEntry"("visibility");

-- CreateIndex
CREATE INDEX "ChangelogEntry_visibility_releaseDate_idx" ON "ChangelogEntry"("visibility", "releaseDate");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageAddon" ADD CONSTRAINT "UsageAddon_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpServerListing" ADD CONSTRAINT "McpServerListing_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentSeat" ADD CONSTRAINT "AgentSeat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentExecution" ADD CONSTRAINT "AgentExecution_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "AgentSeat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consortium_trustees" ADD CONSTRAINT "consortium_trustees_consortiumId_fkey" FOREIGN KEY ("consortiumId") REFERENCES "consortium_policies"("consortiumId") ON DELETE CASCADE ON UPDATE CASCADE;
