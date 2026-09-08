/**
 * Verifies ProjectIntelligenceRecord persistence against the local integration database.
 *
 * Failure modes:
 * - Throws if the schema has not been synchronized to the integration database.
 * - Throws if records are not user-scoped or the idempotency key is not unique.
 * - Deletes only generated integration rows, identified by this run's user IDs.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { buildProjectIntelligenceSnapshot, serializeProjectIntelligenceSources } from "../src/lib/project-intelligence";

const prisma = new PrismaClient();
const runId = randomUUID().replaceAll("-", "");
let ownerUserId: string | null = null;
let otherUserId: string | null = null;

async function verifyProjectIntelligencePersistence(): Promise<void> {
  const [owner, other] = await Promise.all([
    prisma.user.create({ data: { email: `integration-pid-owner-${runId}@example.invalid`, role: "admin" }, select: { id: true } }),
    prisma.user.create({ data: { email: `integration-pid-other-${runId}@example.invalid` }, select: { id: true } }),
  ]);
  ownerUserId = owner.id;
  otherUserId = other.id;

  const memory = await prisma.memoryRecord.create({
    data: {
      title: "Recorded integration memory",
      category: "standard",
      content: "This sanitized record exists only to verify Project Intelligence persistence.",
      userId: owner.id,
    },
    select: { id: true, title: true, category: true, content: true, timestamp: true },
  });
  const snapshot = buildProjectIntelligenceSnapshot({ generatedAt: new Date(), memories: [memory], decisions: [] });
  const idempotencyKey = `integration-pid-${runId}`;
  const pid = await prisma.projectIntelligenceRecord.create({
    data: {
      idempotencyKey,
      userId: owner.id,
      content: snapshot.content,
      sources: serializeProjectIntelligenceSources(snapshot.sources),
    },
    select: { id: true, content: true },
  });
  assert.match(pid.content, /Recorded integration memory/);

  const [ownerRead, otherRead] = await Promise.all([
    prisma.projectIntelligenceRecord.findFirst({ where: { userId: owner.id }, select: { id: true } }),
    prisma.projectIntelligenceRecord.findFirst({ where: { userId: other.id }, select: { id: true } }),
  ]);
  assert.equal(ownerRead?.id, pid.id, "The owner must be able to retrieve the persisted PID record.");
  assert.equal(otherRead, null, "A different user must not receive another user's PID record through a scoped query.");

  await assert.rejects(
    prisma.projectIntelligenceRecord.create({
      data: { idempotencyKey, userId: owner.id, content: "duplicate", sources: "[]" },
    }),
    (error: unknown) => typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "P2002",
    "PID idempotency keys must be unique.",
  );

  console.info("Project Intelligence PostgreSQL integration verification passed.");
}

async function cleanIntegrationRows(): Promise<void> {
  if (ownerUserId) {
    await prisma.projectIntelligenceRecord.deleteMany({ where: { userId: ownerUserId } });
    await prisma.memoryRecord.deleteMany({ where: { userId: ownerUserId } });
    await prisma.user.delete({ where: { id: ownerUserId } });
  }
  if (otherUserId) await prisma.user.delete({ where: { id: otherUserId } });
}

void verifyProjectIntelligencePersistence()
  .then(cleanIntegrationRows)
  .then(() => process.exitCode = 0)
  .catch(async (error: unknown) => {
    console.error("Project Intelligence PostgreSQL integration verification failed.", error instanceof Error ? error.message : "unknown error");
    try {
      await cleanIntegrationRows();
    } catch {
      console.error("Integration verification cleanup failed; inspect only integration-pid- user records.");
    }
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
