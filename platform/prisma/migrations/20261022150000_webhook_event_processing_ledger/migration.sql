CREATE TYPE "WebhookEventStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');

ALTER TABLE "webhook_event_ledger"
  ADD COLUMN "status" "WebhookEventStatus" NOT NULL DEFAULT 'COMPLETED',
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "leaseToken" VARCHAR(64),
  ADD COLUMN "leaseExpiresAt" TIMESTAMP(3),
  ADD COLUMN "lastErrorCode" VARCHAR(100),
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "webhook_event_ledger"
  ALTER COLUMN "processedAt" DROP NOT NULL,
  ALTER COLUMN "processedAt" DROP DEFAULT;

CREATE INDEX "webhook_event_ledger_provider_status_leaseExpiresAt_idx"
  ON "webhook_event_ledger"("provider", "status", "leaseExpiresAt");
