ALTER TABLE "AgentSeat"
ADD COLUMN "orgId" TEXT,
ADD COLUMN "displayName" TEXT,
ADD COLUMN "description" TEXT,
ADD COLUMN "status" TEXT NOT NULL DEFAULT 'active';

CREATE INDEX "AgentSeat_orgId_idx" ON "AgentSeat"("orgId");

ALTER TABLE "AgentSeat"
ADD CONSTRAINT "AgentSeat_orgId_fkey"
FOREIGN KEY ("orgId") REFERENCES "OrgAccount"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
