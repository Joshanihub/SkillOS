ALTER TABLE "User"
  ADD COLUMN "accountStatus" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "suspendedAt" TIMESTAMP(3),
  ADD COLUMN "suspensionReason" TEXT;

CREATE INDEX "User_accountStatus_idx" ON "User"("accountStatus");
