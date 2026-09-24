-- Submitted DCS documents remain non-public until evidence-backed certification.
CREATE TABLE "DeploymentConstitution" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "issuedBy" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL,
  "reviewDate" TIMESTAMP(3) NOT NULL,
  "signature" TEXT,
  "authorizedDomains" JSONB NOT NULL,
  "dataAccessRead" JSONB NOT NULL,
  "dataAccessWrite" JSONB NOT NULL,
  "dataAccessProhibited" JSONB NOT NULL,
  "externalSystemsAllowed" JSONB NOT NULL,
  "externalSystemsProhibited" JSONB NOT NULL,
  "approvalRequirements" JSONB NOT NULL,
  "behavioralConstraints" JSONB NOT NULL,
  "incidentResponse" JSONB NOT NULL,
  "validationReport" JSONB NOT NULL,
  "containmentRating" DOUBLE PRECISION,
  "containmentInteractionCount" INTEGER,
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DeploymentConstitution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DeploymentConstitution_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DeploymentConstitution_deploymentId_key" ON "DeploymentConstitution"("deploymentId");
CREATE INDEX "DeploymentConstitution_ownerId_createdAt_idx" ON "DeploymentConstitution"("ownerId", "createdAt");
CREATE INDEX "DeploymentConstitution_status_issuedAt_idx" ON "DeploymentConstitution"("status", "issuedAt");
