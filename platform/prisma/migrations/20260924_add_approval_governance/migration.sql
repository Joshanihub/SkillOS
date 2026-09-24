-- Durable approval decisions and revocable action delegations. These records do
-- not autonomously execute a deployment action.

CREATE TABLE "ApprovalRequest" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "details" JSONB,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "typedConfirmation" TEXT,
  "requiredConfirmation" TEXT,
  "delegationAllowed" BOOLEAN NOT NULL DEFAULT false,
  "delegationScope" JSONB,
  "userDelegated" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ApprovalRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ApprovalRequest_idempotencyKey_key" ON "ApprovalRequest"("idempotencyKey");
CREATE INDEX "ApprovalRequest_sessionId_status_idx" ON "ApprovalRequest"("sessionId", "status");
CREATE INDEX "ApprovalRequest_userId_status_idx" ON "ApprovalRequest"("userId", "status");
CREATE INDEX "ApprovalRequest_deploymentId_action_status_idx" ON "ApprovalRequest"("deploymentId", "action", "status");
CREATE INDEX "ApprovalRequest_expiresAt_idx" ON "ApprovalRequest"("expiresAt");

CREATE TABLE "UserActionDelegation" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "scope" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "UserActionDelegation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserActionDelegation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "UserActionDelegation_userId_deploymentId_action_idx" ON "UserActionDelegation"("userId", "deploymentId", "action");
CREATE INDEX "UserActionDelegation_userId_revokedAt_idx" ON "UserActionDelegation"("userId", "revokedAt");
