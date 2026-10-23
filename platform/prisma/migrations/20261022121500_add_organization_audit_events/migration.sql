CREATE TABLE "organization_audit_events" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "organization_audit_events_orgId_createdAt_idx" ON "organization_audit_events"("orgId", "createdAt");
CREATE INDEX "organization_audit_events_actorUserId_createdAt_idx" ON "organization_audit_events"("actorUserId", "createdAt");

ALTER TABLE "organization_audit_events"
ADD CONSTRAINT "organization_audit_events_orgId_fkey"
FOREIGN KEY ("orgId") REFERENCES "OrgAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "organization_audit_events"
ADD CONSTRAINT "organization_audit_events_actorUserId_fkey"
FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
