-- Durable, integer-based AI cost attribution. Null cost is intentionally
-- distinct from zero: it means the call completed but no operator-configured
-- price was available for that exact model.

CREATE TABLE "AiCallRecord" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "feature" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "inputTokens" INTEGER NOT NULL,
  "outputTokens" INTEGER NOT NULL,
  "cacheHit" BOOLEAN NOT NULL DEFAULT false,
  "costMicrousd" BIGINT,
  "pricingStatus" TEXT NOT NULL DEFAULT 'unpriced',
  "status" TEXT NOT NULL DEFAULT 'completed',
  "latencyMs" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiCallRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiCallRecord_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "AiCallRecord_createdAt_idx" ON "AiCallRecord"("createdAt");
CREATE INDEX "AiCallRecord_model_createdAt_idx" ON "AiCallRecord"("model", "createdAt");
CREATE INDEX "AiCallRecord_feature_createdAt_idx" ON "AiCallRecord"("feature", "createdAt");
CREATE INDEX "AiCallRecord_userId_createdAt_idx" ON "AiCallRecord"("userId", "createdAt");
