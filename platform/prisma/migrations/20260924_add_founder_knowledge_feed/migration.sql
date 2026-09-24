-- Owner-bound personal knowledge feed.
-- Apply with: npx prisma migrate deploy

CREATE TABLE "FounderKnowledgeItem" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "sourceUrl" TEXT,
  "mediaObjectKey" TEXT,
  "mediaContentType" TEXT,
  "mediaBytes" INTEGER,
  "sourceType" TEXT NOT NULL,
  "rawContent" TEXT NOT NULL,
  "extractedContent" TEXT,
  "topics" TEXT NOT NULL DEFAULT '[]',
  "linkedSkills" TEXT NOT NULL DEFAULT '[]',
  "visibility" TEXT NOT NULL DEFAULT 'personal',
  "ingestionStatus" TEXT NOT NULL DEFAULT 'pending',
  "ingestionError" TEXT,
  "sharedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "FounderKnowledgeItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FounderKnowledgeItem_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "FounderKnowledgeItem_ownerId_sharedAt_idx"
  ON "FounderKnowledgeItem"("ownerId", "sharedAt");
CREATE INDEX "FounderKnowledgeItem_ownerId_visibility_idx"
  ON "FounderKnowledgeItem"("ownerId", "visibility");
CREATE INDEX "FounderKnowledgeItem_ingestionStatus_idx"
  ON "FounderKnowledgeItem"("ingestionStatus");
CREATE UNIQUE INDEX "FounderKnowledgeItem_mediaObjectKey_key"
  ON "FounderKnowledgeItem"("mediaObjectKey");
