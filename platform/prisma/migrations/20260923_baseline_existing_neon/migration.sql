-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerClaim" (
    "id" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "evidenceIndexes" TEXT NOT NULL,

    CONSTRAINT "AnswerClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerEvidence" (
    "id" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "snippet" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "retrievedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnswerEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "industry" TEXT,
    "what" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "when" TEXT NOT NULL,
    "how" TEXT NOT NULL,
    "confidence" INTEGER NOT NULL,
    "limitations" TEXT NOT NULL,
    "requiresCaution" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnswerRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'full',
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Connector" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "logoUrl" TEXT,
    "category" TEXT NOT NULL,
    "authType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "configSchema" TEXT NOT NULL DEFAULT '{}',
    "oauthScopes" TEXT,
    "docsUrl" TEXT,
    "region" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Connector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "skillName" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "prUrl" TEXT,
    "reviewNotes" TEXT,
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    "skillId" TEXT,
    "artifactSha256" TEXT,
    "securityReport" TEXT,
    "sourceContent" TEXT,

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionRecord" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "aiModel" TEXT NOT NULL,
    "aiRecommendation" TEXT NOT NULL,
    "aiReasoning" TEXT NOT NULL,
    "aiConfidence" TEXT NOT NULL,
    "aiEvidenceCited" TEXT NOT NULL DEFAULT '[]',
    "aiWarningsIssued" TEXT NOT NULL DEFAULT '[]',
    "humanDecision" TEXT NOT NULL,
    "humanDecisionConfidence" TEXT NOT NULL,
    "humanStatedReason" TEXT,
    "humanOutcomePrediction" TEXT,
    "humanDecidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "alignedWithAi" BOOLEAN NOT NULL,
    "outcomeIdempotencyKey" TEXT,
    "outcomeDescription" TEXT,
    "outcomeAiWasCorrect" BOOLEAN,
    "outcomeHumanWasCorrect" BOOLEAN,
    "outcomeLearned" TEXT,
    "outcomeRecordedAt" TIMESTAMP(3),
    "aiAccountabilityTriggered" BOOLEAN NOT NULL DEFAULT false,
    "humanAccountabilityTriggered" BOOLEAN NOT NULL DEFAULT false,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,
    "reviewNotes" TEXT,
    "humanDecidedById" TEXT NOT NULL,
    "outcomeRecordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DecisionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeDocument" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "url" TEXT,
    "authorityScore" INTEGER NOT NULL DEFAULT 50,
    "publishedAt" TIMESTAMP(3),
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "metadata" TEXT NOT NULL DEFAULT '{}',
    "embeddingModel" TEXT,
    "embeddingVector" TEXT,

    CONSTRAINT "KnowledgeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryRecord" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isSeeded" BOOLEAN NOT NULL DEFAULT false,
    "authorSkill" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "MemoryRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgAccount" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "logoUrl" TEXT,
    "website" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "plan" TEXT NOT NULL DEFAULT 'team',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgConnector" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "connectorId" TEXT NOT NULL,
    "encryptedConfig" TEXT NOT NULL,
    "testedAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "OrgConnector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joinedAt" TIMESTAMP(3),

    CONSTRAINT "OrgMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectIntelligenceRecord" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sources" TEXT NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectIntelligenceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitPolicy" (
    "id" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "skillAccessLevel" TEXT NOT NULL,
    "dailyQuota" INTEGER NOT NULL,
    "pooled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "orgId" TEXT,
    "date" TEXT NOT NULL,
    "skillAccessLevel" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "skillBreakdown" TEXT NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rating" (
    "id" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Skill" (
    "id" TEXT NOT NULL,
    "skillName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'experimental',
    "domain" TEXT NOT NULL,
    "subdomain" TEXT,
    "tier" INTEGER NOT NULL,
    "accessLevel" TEXT NOT NULL DEFAULT 'ordinary',
    "license" TEXT NOT NULL DEFAULT 'MIT',
    "languages" TEXT NOT NULL DEFAULT 'any',
    "platforms" TEXT NOT NULL DEFAULT 'universal',
    "filePath" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "featureFlag" BOOLEAN NOT NULL DEFAULT true,
    "activationCount" INTEGER NOT NULL DEFAULT 0,
    "verticalTags" TEXT NOT NULL DEFAULT '',
    "successorSkillId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Skill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillActivation" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "skillName" TEXT NOT NULL,
    "apiKeyId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'mcp',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillActivation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "vertical" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillDraft" (
    "id" TEXT NOT NULL,
    "recordingId" TEXT NOT NULL,
    "component1" TEXT,
    "component2" TEXT,
    "component3" TEXT,
    "component4" TEXT,
    "component5" TEXT,
    "component6" TEXT,
    "component7" TEXT,
    "component8" TEXT,
    "component9" TEXT,
    "component10" TEXT,
    "component11" TEXT,
    "component12" TEXT,
    "component13" TEXT,
    "test1Result" TEXT,
    "test2Result" TEXT,
    "test3Result" TEXT,
    "validatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkillDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillRecording" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT,
    "domain" TEXT,
    "vertical" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "transcript" TEXT NOT NULL DEFAULT '[]',
    "extractedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkillRecording_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'free',
    "status" TEXT NOT NULL DEFAULT 'active',
    "verticalAddons" TEXT NOT NULL DEFAULT '',
    "paymentProvider" TEXT,
    "paymentCustomerId" TEXT,
    "paymentSubscriptionId" TEXT,
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "trialEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "githubId" TEXT,
    "name" TEXT,
    "email" TEXT,
    "image" TEXT,
    "githubHandle" TEXT,
    "bio" TEXT,
    "role" TEXT NOT NULL DEFAULT 'user',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "emailVerified" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserConnector" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "connectorId" TEXT NOT NULL,
    "encryptedConfig" TEXT NOT NULL,
    "testedAt" TIMESTAMP(3),
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "UserConnector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValidationResult" (
    "id" TEXT NOT NULL,
    "modelUsed" TEXT NOT NULL,
    "modelTier" TEXT NOT NULL,
    "test1Result" TEXT NOT NULL,
    "test1Prompt" TEXT,
    "test1Notes" TEXT,
    "test2Result" TEXT NOT NULL,
    "test2Prompt" TEXT,
    "test2Notes" TEXT,
    "test3Result" TEXT NOT NULL,
    "test3Prompt" TEXT,
    "test3Notes" TEXT,
    "overallResult" TEXT NOT NULL,
    "regressionNotes" TEXT,
    "validatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,

    CONSTRAINT "ValidationResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "useCase" TEXT,
    "source" TEXT NOT NULL DEFAULT 'homepage',
    "plan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workflow" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "triggerType" TEXT NOT NULL,
    "definition" TEXT NOT NULL,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workflow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowEvent" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowInboundEvent" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowInboundEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowRun" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "initiatedBy" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "input" TEXT NOT NULL DEFAULT '{}',
    "output" TEXT,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowRunAttempt" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "WorkflowRunAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "emoji" TEXT NOT NULL DEFAULT '⚡',
    "triggerType" TEXT NOT NULL,
    "skills" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "vertical" TEXT,
    "tier" TEXT NOT NULL DEFAULT 'starter',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_SkillToCategory" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider" ASC, "providerAccountId" ASC);

-- CreateIndex
CREATE INDEX "AdminAuditLog_adminId_idx" ON "AdminAuditLog"("adminId" ASC);

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt" ASC);

-- CreateIndex
CREATE INDEX "AdminAuditLog_targetType_targetId_idx" ON "AdminAuditLog"("targetType" ASC, "targetId" ASC);

-- CreateIndex
CREATE INDEX "AnswerClaim_answerId_idx" ON "AnswerClaim"("answerId" ASC);

-- CreateIndex
CREATE INDEX "AnswerEvidence_answerId_idx" ON "AnswerEvidence"("answerId" ASC);

-- CreateIndex
CREATE INDEX "AnswerRecord_userId_createdAt_idx" ON "AnswerRecord"("userId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "ApiKey_keyHash_idx" ON "ApiKey"("keyHash" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash" ASC);

-- CreateIndex
CREATE INDEX "ApiKey_userId_idx" ON "ApiKey"("userId" ASC);

-- CreateIndex
CREATE INDEX "Connector_category_idx" ON "Connector"("category" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Connector_name_key" ON "Connector"("name" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Connector_slug_key" ON "Connector"("slug" ASC);

-- CreateIndex
CREATE INDEX "Connector_status_idx" ON "Connector"("status" ASC);

-- CreateIndex
CREATE INDEX "Contribution_artifactSha256_idx" ON "Contribution"("artifactSha256" ASC);

-- CreateIndex
CREATE INDEX "Contribution_status_idx" ON "Contribution"("status" ASC);

-- CreateIndex
CREATE INDEX "Contribution_userId_idx" ON "Contribution"("userId" ASC);

-- CreateIndex
CREATE INDEX "DecisionRecord_aiConfidence_outcomeRecordedAt_idx" ON "DecisionRecord"("aiConfidence" ASC, "outcomeRecordedAt" ASC);

-- CreateIndex
CREATE INDEX "DecisionRecord_alignedWithAi_createdAt_idx" ON "DecisionRecord"("alignedWithAi" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "DecisionRecord_idempotencyKey_key" ON "DecisionRecord"("idempotencyKey" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "DecisionRecord_outcomeIdempotencyKey_key" ON "DecisionRecord"("outcomeIdempotencyKey" ASC);

-- CreateIndex
CREATE INDEX "DecisionRecord_reviewed_createdAt_idx" ON "DecisionRecord"("reviewed" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "DecisionRecord_type_createdAt_idx" ON "DecisionRecord"("type" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "KnowledgeDocument_authorityScore_idx" ON "KnowledgeDocument"("authorityScore" ASC);

-- CreateIndex
CREATE INDEX "KnowledgeDocument_expiresAt_idx" ON "KnowledgeDocument"("expiresAt" ASC);

-- CreateIndex
CREATE INDEX "KnowledgeDocument_retrievedAt_idx" ON "KnowledgeDocument"("retrievedAt" ASC);

-- CreateIndex
CREATE INDEX "KnowledgeDocument_sourceType_idx" ON "KnowledgeDocument"("sourceType" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "KnowledgeDocument_url_key" ON "KnowledgeDocument"("url" ASC);

-- CreateIndex
CREATE INDEX "MemoryRecord_category_idx" ON "MemoryRecord"("category" ASC);

-- CreateIndex
CREATE INDEX "MemoryRecord_timestamp_idx" ON "MemoryRecord"("timestamp" ASC);

-- CreateIndex
CREATE INDEX "MemoryRecord_userId_idx" ON "MemoryRecord"("userId" ASC);

-- CreateIndex
CREATE INDEX "OrgAccount_slug_idx" ON "OrgAccount"("slug" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "OrgAccount_slug_key" ON "OrgAccount"("slug" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "OrgConnector_orgId_connectorId_key" ON "OrgConnector"("orgId" ASC, "connectorId" ASC);

-- CreateIndex
CREATE INDEX "OrgMembership_orgId_idx" ON "OrgMembership"("orgId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "OrgMembership_userId_orgId_key" ON "OrgMembership"("userId" ASC, "orgId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectIntelligenceRecord_idempotencyKey_key" ON "ProjectIntelligenceRecord"("idempotencyKey" ASC);

-- CreateIndex
CREATE INDEX "ProjectIntelligenceRecord_userId_createdAt_idx" ON "ProjectIntelligenceRecord"("userId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "RateLimitPolicy_plan_skillAccessLevel_key" ON "RateLimitPolicy"("plan" ASC, "skillAccessLevel" ASC);

-- CreateIndex
CREATE INDEX "RateLimitUsage_orgId_date_idx" ON "RateLimitUsage"("orgId" ASC, "date" ASC);

-- CreateIndex
CREATE INDEX "RateLimitUsage_userId_date_idx" ON "RateLimitUsage"("userId" ASC, "date" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "RateLimitUsage_userId_orgId_date_skillAccessLevel_key" ON "RateLimitUsage"("userId" ASC, "orgId" ASC, "date" ASC, "skillAccessLevel" ASC);

-- CreateIndex
CREATE INDEX "Rating_skillId_idx" ON "Rating"("skillId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Rating_userId_skillId_key" ON "Rating"("userId" ASC, "skillId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken" ASC);

-- CreateIndex
CREATE INDEX "Skill_accessLevel_idx" ON "Skill"("accessLevel" ASC);

-- CreateIndex
CREATE INDEX "Skill_domain_idx" ON "Skill"("domain" ASC);

-- CreateIndex
CREATE INDEX "Skill_featureFlag_idx" ON "Skill"("featureFlag" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Skill_skillName_key" ON "Skill"("skillName" ASC);

-- CreateIndex
CREATE INDEX "Skill_status_idx" ON "Skill"("status" ASC);

-- CreateIndex
CREATE INDEX "Skill_tier_idx" ON "Skill"("tier" ASC);

-- CreateIndex
CREATE INDEX "SkillActivation_createdAt_idx" ON "SkillActivation"("createdAt" ASC);

-- CreateIndex
CREATE INDEX "SkillActivation_skillName_idx" ON "SkillActivation"("skillName" ASC);

-- CreateIndex
CREATE INDEX "SkillActivation_userId_createdAt_idx" ON "SkillActivation"("userId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SkillCategory_name_key" ON "SkillCategory"("name" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SkillCategory_slug_key" ON "SkillCategory"("slug" ASC);

-- CreateIndex
CREATE INDEX "SkillCategory_vertical_idx" ON "SkillCategory"("vertical" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SkillDraft_recordingId_key" ON "SkillDraft"("recordingId" ASC);

-- CreateIndex
CREATE INDEX "SkillRecording_status_idx" ON "SkillRecording"("status" ASC);

-- CreateIndex
CREATE INDEX "SkillRecording_userId_idx" ON "SkillRecording"("userId" ASC);

-- CreateIndex
CREATE INDEX "Subscription_plan_idx" ON "Subscription"("plan" ASC);

-- CreateIndex
CREATE INDEX "Subscription_status_idx" ON "Subscription"("status" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_userId_key" ON "Subscription"("userId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_githubHandle_key" ON "User"("githubHandle" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "UserConnector_userId_connectorId_key" ON "UserConnector"("userId" ASC, "connectorId" ASC);

-- CreateIndex
CREATE INDEX "UserConnector_userId_idx" ON "UserConnector"("userId" ASC);

-- CreateIndex
CREATE INDEX "ValidationResult_overallResult_idx" ON "ValidationResult"("overallResult" ASC);

-- CreateIndex
CREATE INDEX "ValidationResult_skillId_idx" ON "ValidationResult"("skillId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier" ASC, "token" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token" ASC);

-- CreateIndex
CREATE INDEX "WaitlistEntry_createdAt_idx" ON "WaitlistEntry"("createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_email_key" ON "WaitlistEntry"("email" ASC);

-- CreateIndex
CREATE INDEX "Workflow_orgId_status_idx" ON "Workflow"("orgId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "Workflow_status_idx" ON "Workflow"("status" ASC);

-- CreateIndex
CREATE INDEX "Workflow_userId_updatedAt_idx" ON "Workflow"("userId" ASC, "updatedAt" ASC);

-- CreateIndex
CREATE INDEX "WorkflowEvent_runId_createdAt_idx" ON "WorkflowEvent"("runId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowInboundEvent_deliveryId_key" ON "WorkflowInboundEvent"("deliveryId" ASC);

-- CreateIndex
CREATE INDEX "WorkflowInboundEvent_workflowId_createdAt_idx" ON "WorkflowInboundEvent"("workflowId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "WorkflowRun_initiatedBy_createdAt_idx" ON "WorkflowRun"("initiatedBy" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "WorkflowRun_status_idx" ON "WorkflowRun"("status" ASC);

-- CreateIndex
CREATE INDEX "WorkflowRun_workflowId_createdAt_idx" ON "WorkflowRun"("workflowId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowRunAttempt_runId_attempt_key" ON "WorkflowRunAttempt"("runId" ASC, "attempt" ASC);

-- CreateIndex
CREATE INDEX "WorkflowRunAttempt_status_startedAt_idx" ON "WorkflowRunAttempt"("status" ASC, "startedAt" ASC);

-- CreateIndex
CREATE INDEX "WorkflowTemplate_archived_idx" ON "WorkflowTemplate"("archived" ASC);

-- CreateIndex
CREATE INDEX "WorkflowTemplate_featured_idx" ON "WorkflowTemplate"("featured" ASC);

-- CreateIndex
CREATE INDEX "WorkflowTemplate_vertical_idx" ON "WorkflowTemplate"("vertical" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "_SkillToCategory_AB_unique" ON "_SkillToCategory"("A" ASC, "B" ASC);

-- CreateIndex
CREATE INDEX "_SkillToCategory_B_index" ON "_SkillToCategory"("B" ASC);

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerClaim" ADD CONSTRAINT "AnswerClaim_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "AnswerRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerEvidence" ADD CONSTRAINT "AnswerEvidence_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "AnswerRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerRecord" ADD CONSTRAINT "AnswerRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionRecord" ADD CONSTRAINT "DecisionRecord_humanDecidedById_fkey" FOREIGN KEY ("humanDecidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionRecord" ADD CONSTRAINT "DecisionRecord_outcomeRecordedById_fkey" FOREIGN KEY ("outcomeRecordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryRecord" ADD CONSTRAINT "MemoryRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgConnector" ADD CONSTRAINT "OrgConnector_connectorId_fkey" FOREIGN KEY ("connectorId") REFERENCES "Connector"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgConnector" ADD CONSTRAINT "OrgConnector_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "OrgAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgMembership" ADD CONSTRAINT "OrgMembership_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "OrgAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgMembership" ADD CONSTRAINT "OrgMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectIntelligenceRecord" ADD CONSTRAINT "ProjectIntelligenceRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateLimitUsage" ADD CONSTRAINT "RateLimitUsage_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "OrgAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateLimitUsage" ADD CONSTRAINT "RateLimitUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Skill" ADD CONSTRAINT "Skill_successorSkillId_fkey" FOREIGN KEY ("successorSkillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillDraft" ADD CONSTRAINT "SkillDraft_recordingId_fkey" FOREIGN KEY ("recordingId") REFERENCES "SkillRecording"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillRecording" ADD CONSTRAINT "SkillRecording_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserConnector" ADD CONSTRAINT "UserConnector_connectorId_fkey" FOREIGN KEY ("connectorId") REFERENCES "Connector"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserConnector" ADD CONSTRAINT "UserConnector_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValidationResult" ADD CONSTRAINT "ValidationResult_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValidationResult" ADD CONSTRAINT "ValidationResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "OrgAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowInboundEvent" ADD CONSTRAINT "WorkflowInboundEvent_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_initiatedBy_fkey" FOREIGN KEY ("initiatedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRunAttempt" ADD CONSTRAINT "WorkflowRunAttempt_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SkillToCategory" ADD CONSTRAINT "_SkillToCategory_A_fkey" FOREIGN KEY ("A") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_SkillToCategory" ADD CONSTRAINT "_SkillToCategory_B_fkey" FOREIGN KEY ("B") REFERENCES "SkillCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

