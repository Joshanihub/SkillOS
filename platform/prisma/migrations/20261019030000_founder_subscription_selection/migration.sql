CREATE TABLE "founder_subscription_selections" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "selectedPlan" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3),
  "updatedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "founder_subscription_selections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "founder_subscription_selections_period_check" CHECK ("endsAt" IS NULL OR "endsAt" > "startsAt"),
  CONSTRAINT "founder_subscription_selections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "founder_subscription_selections_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "founder_subscription_selections_userId_key" ON "founder_subscription_selections"("userId");
CREATE INDEX "founder_subscription_selections_startsAt_endsAt_idx" ON "founder_subscription_selections"("startsAt", "endsAt");
