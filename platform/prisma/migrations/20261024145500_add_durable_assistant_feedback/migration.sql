CREATE TABLE "assistant_feedback" (
    "id" TEXT NOT NULL,
    "source" VARCHAR(32) NOT NULL,
    "feedbackKey" VARCHAR(200) NOT NULL,
    "userId" TEXT,
    "rating" VARCHAR(32) NOT NULL,
    "reasonCategory" VARCHAR(32),
    "userComment" VARCHAR(1000),
    "messageQuery" VARCHAR(500),
    "currentPath" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistant_feedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assistant_feedback_source_key_unique"
    ON "assistant_feedback"("source", "feedbackKey");

CREATE INDEX "assistant_feedback_createdAt_idx"
    ON "assistant_feedback"("createdAt");

CREATE INDEX "assistant_feedback_expiresAt_id_idx"
    ON "assistant_feedback"("expiresAt", "id");

CREATE INDEX "assistant_feedback_userId_createdAt_idx"
    ON "assistant_feedback"("userId", "createdAt");

ALTER TABLE "assistant_feedback"
    ADD CONSTRAINT "assistant_feedback_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
