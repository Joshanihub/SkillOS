-- Add refresh-token family tracking so replay revokes the active grant.
ALTER TABLE "OAuthRefreshToken" ADD COLUMN "familyId" TEXT;
UPDATE "OAuthRefreshToken" SET "familyId" = "id" WHERE "familyId" IS NULL;
ALTER TABLE "OAuthRefreshToken" ALTER COLUMN "familyId" SET NOT NULL;
CREATE INDEX "OAuthRefreshToken_familyId_revokedAt_idx"
  ON "OAuthRefreshToken"("familyId", "revokedAt");

-- Access tokens remain self-contained JWTs. This table lets resource-server
-- authorization reject a revoked JWT or any active JWT in a revoked family.
CREATE TABLE "OAuthAccessTokenRevocation" (
  "jti" TEXT NOT NULL,
  "familyId" TEXT,
  "clientId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OAuthAccessTokenRevocation_pkey" PRIMARY KEY ("jti")
);

CREATE UNIQUE INDEX "OAuthAccessTokenRevocation_familyId_key"
  ON "OAuthAccessTokenRevocation"("familyId");
CREATE INDEX "OAuthAccessTokenRevocation_expiresAt_idx"
  ON "OAuthAccessTokenRevocation"("expiresAt");
CREATE INDEX "OAuthAccessTokenRevocation_userId_expiresAt_idx"
  ON "OAuthAccessTokenRevocation"("userId", "expiresAt");
CREATE INDEX "OAuthAccessTokenRevocation_clientId_idx"
  ON "OAuthAccessTokenRevocation"("clientId");

ALTER TABLE "OAuthAccessTokenRevocation"
  ADD CONSTRAINT "OAuthAccessTokenRevocation_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "OAuthClient"("clientId")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OAuthAccessTokenRevocation"
  ADD CONSTRAINT "OAuthAccessTokenRevocation_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
