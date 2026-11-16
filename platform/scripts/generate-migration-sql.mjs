import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve('..');
const skillDatesPath = path.join(rootDir, 'evidence', 'raw', 'skill-dates-reconciled-full.json');
const skillData = JSON.parse(fs.readFileSync(skillDatesPath, 'utf8'));

console.log(`Loaded ${skillData.length} skills from reconciled dates.`);

let skillUpdates = [];
for (const s of skillData) {
  const isHidden = s.neonFeatureFlag === false || s.skill === 'alignment-guardian';
  if (isHidden) {
    skillUpdates.push(`-- ${s.skill}: featureFlag is false (hidden from public catalog) -> NULL
UPDATE "Skill" SET "firstPublishedAt" = NULL WHERE "skillName" IN ('${s.skill}', '${s.skill.replace(/-/g, '_')}');`);
  } else {
    const gitTimestamp = `${s.gitFirstCommit}T00:00:00Z`;
    skillUpdates.push(`-- ${s.skill}: git first-commit date ${s.gitFirstCommit}
UPDATE "Skill" SET "firstPublishedAt" = '${gitTimestamp}'::timestamp WHERE "skillName" IN ('${s.skill}', '${s.skill.replace(/-/g, '_')}');`);
  }
}

const sql = `-- =============================================================================
-- SkillOS: Updates V2 — Additive Schema Migration & Rollout Backfill
-- File:    scripts/migrate-updates-v2.sql
-- Branch:  feat/updates-system
-- Authority: Brief 8 Phase 2 (Amended per Joshua's instructions)
--
-- ALL changes are additive (ADD COLUMN IF NOT EXISTS, nullable / safe defaults).
-- No destructive drops or data loss.
--
-- SCOPE:
--   1. Additive columns on Skill, User, and ChangelogEntry.
--   2. Skill.firstPublishedAt generated from evidence/raw/skill-git-dates.json,
--      explicitly NULL where featureFlag = false (e.g. alignment-guardian).
--   3. ChangelogEntry columns (status, firstPublishedAt, userTitle, userSummary, etc.):
--      - status = 'PUBLISHED' for existing PUBLIC entries
--      - status = 'DRAFT' for unreleased / private entries
--      - firstPublishedAt is NULL for DRAFT rows; set only for PUBLISHED rows.
--   4. User.baselineAt backfill: set to createdAt for existing users.
--   5. Existing-user cursor backfill: UserSectionView for 'changelog' and
--      'changelog-banner' capped at rollout timestamp (2026-11-10T00:00:00Z) or
--      max(user_update_states.readAt), per rollout policy.
--
-- ROLLBACK COMMANDS:
--   ALTER TABLE "Skill"          DROP COLUMN IF EXISTS "firstPublishedAt";
--   ALTER TABLE "User"           DROP COLUMN IF EXISTS "baselineAt";
--   ALTER TABLE "ChangelogEntry" DROP COLUMN IF EXISTS "firstPublishedAt",
--                                DROP COLUMN IF EXISTS "status",
--                                DROP COLUMN IF EXISTS "userTitle",
--                                DROP COLUMN IF EXISTS "userSummary",
--                                DROP COLUMN IF EXISTS "audience",
--                                DROP COLUMN IF EXISTS "importance",
--                                DROP COLUMN IF EXISTS "slug";
--   DELETE FROM "user_section_views" WHERE "section" IN ('changelog', 'changelog-banner') AND "lastViewedAt" = '2026-11-10 00:00:00';
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. ADDITIVE COLUMNS
-- ---------------------------------------------------------------------------

-- Skill: authoritative "new since" date for catalog badges
ALTER TABLE "Skill"
  ADD COLUMN IF NOT EXISTS "firstPublishedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Skill_firstPublishedAt_idx"
  ON "Skill"("firstPublishedAt");

-- User: baseline floor date (signup timestamp) for new-content counting
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "baselineAt" TIMESTAMP(3);

-- ChangelogEntry: lifecycle status, display fields, and search indices
ALTER TABLE "ChangelogEntry"
  ADD COLUMN IF NOT EXISTS "status"          TEXT NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS "firstPublishedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "userTitle"       TEXT,
  ADD COLUMN IF NOT EXISTS "userSummary"     TEXT,
  ADD COLUMN IF NOT EXISTS "audience"        TEXT NOT NULL DEFAULT 'ALL',
  ADD COLUMN IF NOT EXISTS "importance"      TEXT NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN IF NOT EXISTS "slug"            TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "ChangelogEntry_slug_key"
  ON "ChangelogEntry"("slug")
  WHERE "slug" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "ChangelogEntry_status_releaseDate_idx"
  ON "ChangelogEntry"("status", "releaseDate" DESC);

-- ---------------------------------------------------------------------------
-- 2. SKILL BACKFILL (from evidence/raw/skill-git-dates.json)
--    Per-skill UPDATEs with git first-commit timestamps.
--    Explicitly NULL for skills with featureFlag = false.
-- ---------------------------------------------------------------------------

${skillUpdates.join('\n\n')}

-- Fallback for any skill not explicitly matched above:
UPDATE "Skill"
SET "firstPublishedAt" = NULL
WHERE "featureFlag" = false;

-- ---------------------------------------------------------------------------
-- 3. USER BASELINE BACKFILL
-- ---------------------------------------------------------------------------

UPDATE "User"
SET "baselineAt" = "createdAt"
WHERE "baselineAt" IS NULL;

-- ---------------------------------------------------------------------------
-- 4. CHANGELOG BACKFILL
--    Existing PUBLIC entries -> PUBLISHED with firstPublishedAt set.
--    Non-PUBLIC entries remain DRAFT with firstPublishedAt = NULL.
-- ---------------------------------------------------------------------------

-- Mark existing PUBLIC entries as PUBLISHED
UPDATE "ChangelogEntry"
SET
  "status"           = 'PUBLISHED',
  "firstPublishedAt" = COALESCE("releaseDate", "createdAt")
WHERE "visibility" = 'PUBLIC'
  AND "status" = 'DRAFT';

-- Ensure DRAFT rows have firstPublishedAt = NULL
UPDATE "ChangelogEntry"
SET "firstPublishedAt" = NULL
WHERE "status" = 'DRAFT';

-- ---------------------------------------------------------------------------
-- 5. EXISTING USER CURSOR ROLLOUT BACKFILL
--    Backfill UserSectionView for 'changelog' and 'changelog-banner'
--    to prevent existing accounts from being flooded with historical entries.
--    Cursor = max(user_update_states.readAt) or rollout cap (2026-11-10T00:00:00Z).
-- ---------------------------------------------------------------------------

-- Upsert 'changelog' section view for all existing users
INSERT INTO "user_section_views" ("id", "userId", "section", "lastViewedAt")
SELECT
  'b8_rollout_chg_' || u.id,
  u.id,
  'changelog',
  GREATEST(
    COALESCE(
      (SELECT MAX(s."readAt") FROM "user_update_states" s WHERE s."userId" = u.id AND s."readAt" IS NOT NULL),
      u."createdAt"
    ),
    '2026-11-10 00:00:00'::timestamp
  )
FROM "User" u
ON CONFLICT ("userId", "section")
DO UPDATE SET
  "lastViewedAt" = GREATEST("user_section_views"."lastViewedAt", EXCLUDED."lastViewedAt");

-- Upsert 'changelog-banner' section view for all existing users
INSERT INTO "user_section_views" ("id", "userId", "section", "lastViewedAt")
SELECT
  'b8_rollout_ban_' || u.id,
  u.id,
  'changelog-banner',
  GREATEST(
    COALESCE(
      (SELECT MAX(s."readAt") FROM "user_update_states" s WHERE s."userId" = u.id AND s."readAt" IS NOT NULL),
      u."createdAt"
    ),
    '2026-11-10 00:00:00'::timestamp
  )
FROM "User" u
ON CONFLICT ("userId", "section")
DO UPDATE SET
  "lastViewedAt" = GREATEST("user_section_views"."lastViewedAt", EXCLUDED."lastViewedAt");

COMMIT;
`;

const outputPath = path.join(rootDir, 'scripts', 'migrate-updates-v2.sql');
fs.writeFileSync(outputPath, sql, 'utf8');
console.log(`Generated migration SQL at: ${outputPath}`);
