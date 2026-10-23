import { appendFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../../src/lib/prisma";

const CONFORMANCE_EMAIL = "nightly-conformance@example.invalid";

async function main(): Promise<void> {
  const githubEnvPath = process.env.GITHUB_ENV;
  if (!githubEnvPath) {
    throw new Error("GITHUB_ENV is required so the short-lived test API key is not printed to logs.");
  }

  const userId = `nightly-conformance-${randomBytes(12).toString("hex")}`;
  const rawKey = `sk-os-${randomBytes(32).toString("hex")}`;
  const keyHash = createHash("sha256").update(rawKey).digest("hex");

  await appendFile(
    githubEnvPath,
    `CONFORMANCE_USER_ID=${userId}\nCONFORMANCE_API_KEY=${rawKey}\n`,
    { encoding: "utf8", mode: 0o600 },
  );
  await prisma.$transaction([
    prisma.user.create({
      data: { id: userId, email: CONFORMANCE_EMAIL, name: "Nightly Conformance Test", role: "user" },
    }),
    prisma.subscription.create({ data: { userId, plan: "enterprise", status: "active" } }),
    prisma.apiKey.create({
      data: {
        userId,
        name: "Ephemeral nightly conformance key",
        keyHash,
        keyPrefix: rawKey.slice(0, 8),
        scope: "full",
      },
    }),
  ]);
  console.log("Prepared an ephemeral enterprise test principal and API key; credentials were not written to logs.");
}

main()
  .catch((error: unknown) => {
    console.error("Activation sweep principal setup failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
