CREATE TABLE "access_overrides" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "plan" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "reason" TEXT NOT NULL,
  "customerDescription" TEXT,
  "internalNote" TEXT,
  "createdById" TEXT NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "revokedById" TEXT,
  "revokeReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "access_overrides_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "access_overrides_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "access_overrides_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "access_overrides_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "access_overrides_userId_status_startsAt_endsAt_idx" ON "access_overrides"("userId", "status", "startsAt", "endsAt");
CREATE INDEX "access_overrides_createdById_createdAt_idx" ON "access_overrides"("createdById", "createdAt");

CREATE TABLE "platform_ownership" (
  "id" TEXT NOT NULL DEFAULT 'primary',
  "userId" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "assignedById" TEXT,
  "reason" TEXT NOT NULL,
  CONSTRAINT "platform_ownership_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "platform_ownership_userId_key" UNIQUE ("userId"),
  CONSTRAINT "platform_ownership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
ALTER TABLE "platform_ownership" ADD CONSTRAINT "platform_ownership_primary_only" CHECK ("id" = 'primary');
