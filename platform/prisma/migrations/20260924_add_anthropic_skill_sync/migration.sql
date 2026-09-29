-- Optional external reference only. A SkillOS Labs Inc Skill remains authoritative if
-- Anthropic synchronization is unavailable or fails.
ALTER TABLE "Skill" ADD COLUMN "anthropicSkillId" TEXT;
ALTER TABLE "Skill" ADD COLUMN "anthropicSkillSyncedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Skill_anthropicSkillId_key" ON "Skill"("anthropicSkillId");
