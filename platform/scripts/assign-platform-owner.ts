/** Trusted one-time bootstrap. Run only in an authenticated operator environment. */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

function getBootstrapInputs(): { userId: string; githubSubjectId: string } {
  const userId = process.env.PLATFORM_OWNER_USER_ID?.trim();
  const githubSubjectId = process.env.PLATFORM_OWNER_GITHUB_ID?.trim();
  if (!userId || !githubSubjectId) {
    throw new Error("Set PLATFORM_OWNER_USER_ID and PLATFORM_OWNER_GITHUB_ID to the already verified canonical user and linked GitHub provider subject.");
  }
  return { userId, githubSubjectId };
}

async function main(): Promise<void> {
  const { userId, githubSubjectId } = getBootstrapInputs();
  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async (transaction) => {
      const target = await transaction.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, githubId: true, accounts: { where: { provider: "github", providerAccountId: githubSubjectId }, select: { id: true } } },
      });
      if (!target || target.githubId !== githubSubjectId || target.accounts.length !== 1) {
        throw new Error("Owner bootstrap refused: user ID must already be linked to the exact verified GitHub subject ID.");
      }
      const existingOwner = await transaction.platformOwnership.findUnique({ where: { id: "primary" }, select: { userId: true } });
      if (existingOwner && existingOwner.userId !== userId) {
        throw new Error("Owner bootstrap refused: a different platform owner is already assigned.");
      }
      if (existingOwner?.userId === userId) return;
      await transaction.platformOwnership.upsert({
        where: { id: "primary" },
        create: { id: "primary", userId, assignedById: userId, reason: "Founder ownership bootstrap verified against linked GitHub subject." },
        update: {},
      });
      await transaction.adminAuditLog.create({
        data: {
          adminId: userId,
          action: "platform.owner_assigned",
          targetType: "user",
          targetId: userId,
          before: JSON.stringify({ role: target.role, ownerRecordPresent: Boolean(existingOwner) }),
          after: JSON.stringify({ capability: "platform_owner", verification: "linked_github_subject_id" }),
        },
      });
    }, { maxWait: 15_000, timeout: 30_000 });
    console.info("Platform owner assignment verified for the GitHub-linked canonical user.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Platform owner bootstrap failed.", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
