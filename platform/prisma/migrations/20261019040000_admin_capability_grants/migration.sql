CREATE TABLE "admin_capability_grants" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  "grantedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_capability_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_capability_grants_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "admin_capability_grants_grantedById_fkey"
    FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "admin_capability_grants_userId_capability_key"
  ON "admin_capability_grants"("userId", "capability");
CREATE INDEX "admin_capability_grants_capability_idx"
  ON "admin_capability_grants"("capability");
CREATE INDEX "admin_capability_grants_grantedById_createdAt_idx"
  ON "admin_capability_grants"("grantedById", "createdAt");
