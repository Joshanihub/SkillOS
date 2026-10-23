ALTER TABLE "consortium_trustees"
  ALTER COLUMN "status" SET DEFAULT 'PENDING_VERIFICATION';

-- Existing records predate proof-of-possession and must not remain trusted by default.
UPDATE "consortium_trustees"
  SET "status" = 'PENDING_VERIFICATION'
  WHERE "status" = 'ACTIVE';

CREATE TABLE "consortium_trustee_challenges" (
  "id" TEXT NOT NULL,
  "consortiumId" TEXT NOT NULL,
  "did" TEXT NOT NULL,
  "nonceHash" VARCHAR(64) NOT NULL,
  "keyFingerprint" VARCHAR(64) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "consortium_trustee_challenges_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "consortium_trustee_challenges_consortiumId_did_fkey"
    FOREIGN KEY ("consortiumId", "did")
    REFERENCES "consortium_trustees"("consortiumId", "did")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "consortium_trustee_challenges_consortiumId_did_expiresAt_idx"
  ON "consortium_trustee_challenges"("consortiumId", "did", "expiresAt");
CREATE INDEX "consortium_trustee_challenges_expiresAt_consumedAt_idx"
  ON "consortium_trustee_challenges"("expiresAt", "consumedAt");
