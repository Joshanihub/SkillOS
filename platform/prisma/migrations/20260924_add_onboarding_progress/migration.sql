-- Server-observed onboarding evidence. Activation remains sourced from the
-- existing SkillActivation ledger rather than duplicated here.

CREATE TABLE "OnboardingProgress" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "apiKeyCreatedAt" TIMESTAMP(3),
  "registryOpenedAt" TIMESTAMP(3),
  "dismissedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "OnboardingProgress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OnboardingProgress_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "OnboardingProgress_userId_key" ON "OnboardingProgress"("userId");
