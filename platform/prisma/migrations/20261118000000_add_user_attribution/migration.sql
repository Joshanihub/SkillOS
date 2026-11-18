-- CreateTable
CREATE TABLE "UserAttribution" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmContent" TEXT,
    "utmTerm" TEXT,
    "referrerHost" TEXT,
    "landingPath" TEXT,
    "touchTimestamp" TIMESTAMP(3),
    "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAttribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserAttribution_userId_key" ON "UserAttribution"("userId");

-- CreateIndex
CREATE INDEX "UserAttribution_utmCampaign_idx" ON "UserAttribution"("utmCampaign");

-- CreateIndex
CREATE INDEX "UserAttribution_utmSource_idx" ON "UserAttribution"("utmSource");

-- AddForeignKey
ALTER TABLE "UserAttribution" ADD CONSTRAINT "UserAttribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
