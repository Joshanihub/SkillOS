-- Append-only, privacy-minimized receipts for model evaluation runs.
-- Raw prompts, outputs, tool-call parameters, provider errors, and grader
-- rationales remain out of this table; the application records their SHA-256
-- commitments instead. This keeps the durable audit surface useful without
-- automatically retaining evaluation content that may be sensitive.

CREATE TABLE "EvaluationRunRecord" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "skillVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "finalVerdict" TEXT NOT NULL,
    "passToTheK" DOUBLE PRECISION NOT NULL,
    "passAtK" DOUBLE PRECISION NOT NULL,
    "kValue" INTEGER NOT NULL,
    "totalCases" INTEGER NOT NULL,
    "casesPassingAllK" INTEGER NOT NULL,
    "casesPassingAtLeastOne" INTEGER NOT NULL,
    "evidencePayload" TEXT NOT NULL,
    "evidenceSha256" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "interruptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationRunRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EvaluationRunRecord_skillId_createdAt_idx" ON "EvaluationRunRecord"("skillId", "createdAt");
CREATE INDEX "EvaluationRunRecord_createdAt_idx" ON "EvaluationRunRecord"("createdAt");

CREATE FUNCTION "prevent_evaluation_run_evidence_mutation"()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'EvaluationRunRecord rows are append-only evidence and cannot be modified or deleted.'
        USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "EvaluationRunRecord_append_only"
BEFORE UPDATE OR DELETE ON "EvaluationRunRecord"
FOR EACH ROW EXECUTE FUNCTION "prevent_evaluation_run_evidence_mutation"();
