-- =============================================================================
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
  ON "ChangelogEntry"("slug");

CREATE INDEX IF NOT EXISTS "ChangelogEntry_status_releaseDate_idx"
  ON "ChangelogEntry"("status", "releaseDate" DESC);

-- ---------------------------------------------------------------------------
-- 2. SKILL BACKFILL (from evidence/raw/skill-git-dates.json)
--    Per-skill UPDATEs with git first-commit timestamps.
--    Explicitly NULL for skills with featureFlag = false.
-- ---------------------------------------------------------------------------

-- alignment-guardian: featureFlag is false (hidden from public catalog) -> NULL
UPDATE "Skill" SET "firstPublishedAt" = NULL WHERE "skillName" IN ('alignment-guardian', 'alignment_guardian');

-- codebase-audit-before-build: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('codebase-audit-before-build', 'codebase_audit_before_build');

-- hallucination-guard: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('hallucination-guard', 'hallucination_guard');

-- security-principles: git first-commit date 2026-07-14
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-14T00:00:00Z'::timestamp WHERE "skillName" IN ('security-principles', 'security_principles');

-- software-architect: git first-commit date 2026-07-12
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-12T00:00:00Z'::timestamp WHERE "skillName" IN ('software-architect', 'software_architect');

-- systems-thinking: git first-commit date 2026-07-18
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-18T00:00:00Z'::timestamp WHERE "skillName" IN ('systems-thinking', 'systems_thinking');

-- agentic-workflow-specialist: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('agentic-workflow-specialist', 'agentic_workflow_specialist');

-- agriculture-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('agriculture-specialist', 'agriculture_specialist');

-- backend-specialist: git first-commit date 2026-07-14
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-14T00:00:00Z'::timestamp WHERE "skillName" IN ('backend-specialist', 'backend_specialist');

-- cybersecurity-specialist: git first-commit date 2026-08-23
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-23T00:00:00Z'::timestamp WHERE "skillName" IN ('cybersecurity-specialist', 'cybersecurity_specialist');

-- data-science-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('data-science-specialist', 'data_science_specialist');

-- database-specialist: git first-commit date 2026-07-14
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-14T00:00:00Z'::timestamp WHERE "skillName" IN ('database-specialist', 'database_specialist');

-- devops-specialist: git first-commit date 2026-07-14
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-14T00:00:00Z'::timestamp WHERE "skillName" IN ('devops-specialist', 'devops_specialist');

-- education-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('education-specialist', 'education_specialist');

-- energy-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('energy-specialist', 'energy_specialist');

-- finance-specialist: git first-commit date 2026-09-30
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-30T00:00:00Z'::timestamp WHERE "skillName" IN ('finance-specialist', 'finance_specialist');

-- financial-due-diligence: git first-commit date 2026-09-09
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-09T00:00:00Z'::timestamp WHERE "skillName" IN ('financial-due-diligence', 'financial_due_diligence');

-- fintech-specialist: git first-commit date 2026-08-23
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-23T00:00:00Z'::timestamp WHERE "skillName" IN ('fintech-specialist', 'fintech_specialist');

-- frontend-specialist: git first-commit date 2026-07-12
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-12T00:00:00Z'::timestamp WHERE "skillName" IN ('frontend-specialist', 'frontend_specialist');

-- government-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('government-specialist', 'government_specialist');

-- healthcare-specialist: git first-commit date 2026-08-23
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-23T00:00:00Z'::timestamp WHERE "skillName" IN ('healthcare-specialist', 'healthcare_specialist');

-- hospitality-specialist: git first-commit date 2026-09-30
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-30T00:00:00Z'::timestamp WHERE "skillName" IN ('hospitality-specialist', 'hospitality_specialist');

-- industry-analyst: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('industry-analyst', 'industry_analyst');

-- industry-knowledge-anchor: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('industry-knowledge-anchor', 'industry_knowledge_anchor');

-- legal-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('legal-specialist', 'legal_specialist');

-- logistics-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('logistics-specialist', 'logistics_specialist');

-- manufacturing-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('manufacturing-specialist', 'manufacturing_specialist');

-- media-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('media-specialist', 'media_specialist');

-- ml-ai-specialist: git first-commit date 2026-07-18
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-18T00:00:00Z'::timestamp WHERE "skillName" IN ('ml-ai-specialist', 'ml_ai_specialist');

-- mobile-specialist: git first-commit date 2026-07-19
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-19T00:00:00Z'::timestamp WHERE "skillName" IN ('mobile-specialist', 'mobile_specialist');

-- model-intelligence: git first-commit date 2026-10-12
UPDATE "Skill" SET "firstPublishedAt" = '2026-10-12T00:00:00Z'::timestamp WHERE "skillName" IN ('model-intelligence', 'model_intelligence');

-- real-estate-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('real-estate-specialist', 'real_estate_specialist');

-- retail-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('retail-specialist', 'retail_specialist');

-- tourism-specialist: git first-commit date 2026-09-30
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-30T00:00:00Z'::timestamp WHERE "skillName" IN ('tourism-specialist', 'tourism_specialist');

-- docker-specialist: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('docker-specialist', 'docker_specialist');

-- industry-intelligence: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('industry-intelligence', 'industry_intelligence');

-- nextjs-expert: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('nextjs-expert', 'nextjs_expert');

-- nodejs-expert: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('nodejs-expert', 'nodejs_expert');

-- postgresql-specialist: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('postgresql-specialist', 'postgresql_specialist');

-- python-specialist: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('python-specialist', 'python_specialist');

-- react-expert: git first-commit date 2026-07-12
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-12T00:00:00Z'::timestamp WHERE "skillName" IN ('react-expert', 'react_expert');

-- typescript-specialist: git first-commit date 2026-07-18
UPDATE "Skill" SET "firstPublishedAt" = '2026-07-18T00:00:00Z'::timestamp WHERE "skillName" IN ('typescript-specialist', 'typescript_specialist');

-- accessible-interaction-patterns: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('accessible-interaction-patterns', 'accessible_interaction_patterns');

-- auth-patterns: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('auth-patterns', 'auth_patterns');

-- cicd-patterns: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('cicd-patterns', 'cicd_patterns');

-- design-token-architecture: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('design-token-architecture', 'design_token_architecture');

-- fact-checker: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('fact-checker', 'fact_checker');

-- motion-and-reduced-motion: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('motion-and-reduced-motion', 'motion_and_reduced_motion');

-- prompt-quality-evaluator: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('prompt-quality-evaluator', 'prompt_quality_evaluator');

-- responsive-composition-patterns: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('responsive-composition-patterns', 'responsive_composition_patterns');

-- testing-patterns: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('testing-patterns', 'testing_patterns');

-- visual-system-governance: git first-commit date 2026-09-20
UPDATE "Skill" SET "firstPublishedAt" = '2026-09-20T00:00:00Z'::timestamp WHERE "skillName" IN ('visual-system-governance', 'visual_system_governance');

-- agentic-orchestrator: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('agentic-orchestrator', 'agentic_orchestrator');

-- judgment-engine: git first-commit date 2026-08-08
UPDATE "Skill" SET "firstPublishedAt" = '2026-08-08T00:00:00Z'::timestamp WHERE "skillName" IN ('judgment-engine', 'judgment_engine');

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
