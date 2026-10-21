-- CreateEnum
CREATE TYPE "UpdateAudience" AS ENUM ('USER', 'ADMIN', 'OWNER');

-- CreateEnum
CREATE TYPE "UpdateEventKind" AS ENUM ('NEW', 'IMPROVED', 'FIXED', 'REMOVED', 'NOTICE');

-- CreateEnum
CREATE TYPE "UpdateEventSourceType" AS ENUM ('MANUAL', 'CHANGELOG_SYNC', 'SYSTEM');

-- CreateTable
CREATE TABLE "update_events" (
    "id" TEXT NOT NULL,
    "audience" "UpdateAudience" NOT NULL DEFAULT 'USER',
    "section" TEXT NOT NULL,
    "kind" "UpdateEventKind" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "summary" VARCHAR(500) NOT NULL,
    "itemType" TEXT,
    "itemRef" TEXT,
    "href" TEXT,
    "sourceType" "UpdateEventSourceType" NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "releaseId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "update_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_update_states" (
    "userId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "seenAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_update_states_pkey" PRIMARY KEY ("userId","eventId")
);

-- CreateIndex
CREATE INDEX "update_events_audience_section_publishedAt_idx" ON "update_events"("audience", "section", "publishedAt");

-- CreateIndex
CREATE INDEX "update_events_expiresAt_idx" ON "update_events"("expiresAt");

-- CreateIndex
CREATE INDEX "update_events_createdById_createdAt_idx" ON "update_events"("createdById", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "update_events_sourceType_sourceId_kind_section_key" ON "update_events"("sourceType", "sourceId", "kind", "section");

-- CreateIndex
CREATE INDEX "user_update_states_eventId_readAt_idx" ON "user_update_states"("eventId", "readAt");

-- AddForeignKey
ALTER TABLE "update_events" ADD CONSTRAINT "update_events_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_update_states" ADD CONSTRAINT "user_update_states_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_update_states" ADD CONSTRAINT "user_update_states_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "update_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
