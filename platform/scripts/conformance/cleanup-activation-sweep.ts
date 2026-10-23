import { prisma } from "../../src/lib/prisma";

const CONFORMANCE_EMAIL = "nightly-conformance@example.invalid";

async function main(): Promise<void> {
  const requestedUserId = process.env.CONFORMANCE_USER_ID;
  const user = requestedUserId
    ? await prisma.user.findUnique({
      where: { id: requestedUserId },
      select: { id: true, email: true },
    })
    : await prisma.user.findUnique({
      where: { email: CONFORMANCE_EMAIL },
      select: { id: true, email: true },
    });

  if (!user) {
    console.log("No ephemeral conformance principal remained to clean up.");
    return;
  }
  if (!/^nightly-conformance-[a-f0-9]{24}$/.test(user.id)) {
    throw new Error("A valid CONFORMANCE_USER_ID is required before cleanup.");
  }
  if (user.email !== CONFORMANCE_EMAIL) {
    throw new Error("Refusing cleanup because the conformance user ID belongs to a different account.");
  }

  const [activationEvents, quotaRows] = await prisma.$transaction([
    prisma.skillActivation.deleteMany({ where: { userId: user.id } }),
    prisma.rateLimitUsage.deleteMany({ where: { userId: user.id } }),
    prisma.user.delete({ where: { id: user.id } }),
  ]);

  console.log(`Cleaned up the ephemeral conformance principal, ${activationEvents.count} activation event(s), and ${quotaRows.count} quota row(s).`);
}

main()
  .catch((error: unknown) => {
    console.error("Activation sweep cleanup failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
