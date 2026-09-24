-- Governed, public release history. A changelog entry is an operator-authored
-- statement of impact; it does not infer a release from a source-control commit.

CREATE TYPE "ChangeType" AS ENUM (
  'FEATURE',
  'FIX',
  'SECURITY',
  'BREAKING',
  'IMPROVEMENT',
  'GOVERNANCE',
  'DOCS'
);

CREATE TABLE "ChangelogEntry" (
  "id" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "releaseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "type" "ChangeType" NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "technicalDetails" TEXT,
  "affectedSections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "repairRef" TEXT,
  "buildRef" TEXT,
  "isBreaking" BOOLEAN NOT NULL DEFAULT false,
  "commitHash" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChangelogEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ChangelogEntry_releaseDate_idx" ON "ChangelogEntry"("releaseDate");
CREATE INDEX "ChangelogEntry_type_idx" ON "ChangelogEntry"("type");
CREATE INDEX "ChangelogEntry_releaseDate_type_idx" ON "ChangelogEntry"("releaseDate", "type");
