-- Preserve historical Answer Studio scores while removing them from the active model.
ALTER TABLE "AnswerRecord"
  ALTER COLUMN "confidence" DROP NOT NULL;

COMMENT ON COLUMN "AnswerRecord"."confidence" IS
  'Legacy uncalibrated heuristic score. Retained for historical rows only; not written, displayed, or used by current Answer Studio.';

-- Allow a human decision record to exist without claiming an AI recommendation was made.
ALTER TABLE "DecisionRecord"
  ADD COLUMN "idempotencyPayloadHash" VARCHAR(64),
  ADD COLUMN "outcomePayloadHash" VARCHAR(64),
  ALTER COLUMN "aiModel" DROP NOT NULL,
  ALTER COLUMN "aiRecommendation" DROP NOT NULL,
  ALTER COLUMN "aiReasoning" DROP NOT NULL,
  ALTER COLUMN "aiConfidence" DROP NOT NULL,
  ALTER COLUMN "alignedWithAi" DROP NOT NULL;

COMMENT ON COLUMN "DecisionRecord"."alignedWithAi" IS
  'True or false only when an AI recommendation was recorded; null means no comparison was made.';
