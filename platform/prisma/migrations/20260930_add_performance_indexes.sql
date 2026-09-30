-- SkillOS Labs Inc — Performance Optimization Indexes
-- Migration: Add missing indexes for frequently queried patterns
-- Date: 2026-09-30

-- Skill table: frequently filtered by domain, tier, and searchable fields
CREATE INDEX IF NOT EXISTS "Skill_domain_idx" ON "Skill"("domain");
CREATE INDEX IF NOT EXISTS "Skill_tier_idx" ON "Skill"("tier");
CREATE INDEX IF NOT EXISTS "Skill_featureFlag_status_idx" ON "Skill"("featureFlag", "status");
CREATE INDEX IF NOT EXISTS "Skill_updatedAt_idx" ON "Skill"("updatedAt" DESC);

-- Workflow: frequently queried by userId + status combination
CREATE INDEX IF NOT EXISTS "Workflow_userId_status_idx" ON "Workflow"("userId", "status");
CREATE INDEX IF NOT EXISTS "Workflow_userId_updatedAt_idx" ON "Workflow"("userId", "updatedAt" DESC);

-- WorkflowRun: queried by workflow + status + created date
CREATE INDEX IF NOT EXISTS "WorkflowRun_workflowId_status_idx" ON "WorkflowRun"("workflowId", "status");
CREATE INDEX IF NOT EXISTS "WorkflowRun_workflowId_createdAt_idx" ON "WorkflowRun"("workflowId", "createdAt" DESC);

-- SkillActivation: user analytics queries
CREATE INDEX IF NOT EXISTS "SkillActivation_userId_createdAt_idx" ON "SkillActivation"("userId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "SkillActivation_skillName_createdAt_idx" ON "SkillActivation"("skillName", "createdAt" DESC);

-- MemoryRecord: frequently filtered by projectId + tags
CREATE INDEX IF NOT EXISTS "MemoryRecord_projectId_idx" ON "MemoryRecord"("projectId");
CREATE INDEX IF NOT EXISTS "MemoryRecord_userId_projectId_idx" ON "MemoryRecord"("userId", "projectId");

-- KnowledgeDocument: filtered by sourceType, authorityScore, and status
CREATE INDEX IF NOT EXISTS "KnowledgeDocument_sourceType_authorityScore_idx" ON "KnowledgeDocument"("sourceType", "authorityScore" DESC);
CREATE INDEX IF NOT EXISTS "KnowledgeDocument_status_retrievedAt_idx" ON "KnowledgeDocument"("status", "retrievedAt" DESC);

-- DecisionRecord: analytics and audit queries
CREATE INDEX IF NOT EXISTS "DecisionRecord_userId_createdAt_idx" ON "DecisionRecord"("userId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "DecisionRecord_alignedWithAi_idx" ON "DecisionRecord"("alignedWithAi");

-- Connector: frequently queried by category and status
CREATE INDEX IF NOT EXISTS "Connector_category_status_idx" ON "Connector"("category", "status");

-- UserConnector: user's active connectors
CREATE INDEX IF NOT EXISTS "UserConnector_userId_status_idx" ON "UserConnector"("userId", "status");

-- RateLimitUsage: queried by user/org + date range
CREATE INDEX IF NOT EXISTS "RateLimitUsage_userId_date_idx" ON "RateLimitUsage"("userId", "date" DESC);
CREATE INDEX IF NOT EXISTS "RateLimitUsage_orgAccountId_date_idx" ON "RateLimitUsage"("orgAccountId", "date" DESC);

-- AdminAuditLog: admin dashboard queries
CREATE INDEX IF NOT EXISTS "AdminAuditLog_action_createdAt_idx" ON "AdminAuditLog"("action", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "AdminAuditLog_userId_createdAt_idx" ON "AdminAuditLog"("userId", "createdAt" DESC);
