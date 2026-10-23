ALTER TABLE "Workflow"
ADD COLUMN "githubRepository" TEXT;

CREATE INDEX "Workflow_triggerType_status_githubRepository_idx"
ON "Workflow"("triggerType", "status", "githubRepository");
