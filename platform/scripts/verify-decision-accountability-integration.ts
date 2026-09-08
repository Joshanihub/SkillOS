/**
 * Verifies DecisionRecord persistence against a real PostgreSQL integration database.
 *
 * Failure modes:
 * - Throws when DATABASE_URL does not identify a reachable, schema-synchronized database.
 * - Throws if the outcome compare-and-set guard permits a second write.
 * - Deletes only rows created by this run, identified by its generated user and decision IDs.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const runId = randomUUID().replaceAll("-", "");
let integrationUserId: string | null = null;
let decisionRecordId: string | null = null;
let auditLogIds: string[] = [];

async function verifyDecisionAccountabilityPersistence(): Promise<void> {
  const integrationUser = await prisma.user.create({
    data: {
      email: `integration-decision-${runId}@example.invalid`,
      name: "Decision accountability integration verifier",
      role: "admin",
    },
    select: { id: true },
  });
  integrationUserId = integrationUser.id;

  const decision = await prisma.$transaction(async (transaction) => {
    const createdDecision = await transaction.decisionRecord.create({
      data: {
        idempotencyKey: `integration-create-${runId}`,
        type: "ROADMAP_CHANGE",
        context: "Integration verification for the persistent local DecisionRecord schema.",
        aiModel: "integration-verifier",
        aiRecommendation: "DEFER",
        aiReasoning: "This is a non-production persistence verification with no external recommendation.",
        aiConfidence: "LOW",
        aiEvidenceCited: JSON.stringify(["integration-verifier"]),
        aiWarningsIssued: JSON.stringify(["No production decision is represented by this record."]),
        humanDecision: "DEFERRED",
        humanDecisionConfidence: "LOW",
        alignedWithAi: true,
        humanDecidedById: integrationUser.id,
      },
      select: { id: true, idempotencyKey: true },
    });
    const auditLog = await transaction.adminAuditLog.create({
      data: {
        adminId: integrationUser.id,
        action: "decision_record.created",
        targetType: "decision_record",
        targetId: createdDecision.id,
        after: JSON.stringify({ integrationVerification: true }),
      },
      select: { id: true },
    });
    auditLogIds.push(auditLog.id);
    return createdDecision;
  });
  decisionRecordId = decision.id;
  assert.match(decision.idempotencyKey, /^integration-create-/);

  const firstOutcomeWrite = await prisma.$transaction(async (transaction) => {
    const outcomeRecordedAt = new Date();
    const update = await transaction.decisionRecord.updateMany({
      where: { id: decision.id, outcomeRecordedAt: null },
      data: {
        outcomeIdempotencyKey: `integration-outcome-${runId}`,
        outcomeDescription: "The persistent integration database accepted one outcome write for this sanitized verification record.",
        outcomeAiWasCorrect: null,
        outcomeHumanWasCorrect: null,
        outcomeLearned: "The schema supports an explicitly inconclusive outcome without manufacturing correctness.",
        outcomeRecordedAt,
        outcomeRecordedById: integrationUser.id,
      },
    });
    const auditLog = await transaction.adminAuditLog.create({
      data: {
        adminId: integrationUser.id,
        action: "decision_record.outcome_recorded",
        targetType: "decision_record",
        targetId: decision.id,
        after: JSON.stringify({ integrationVerification: true, outcomeWriteCount: update.count }),
      },
      select: { id: true },
    });
    auditLogIds.push(auditLog.id);
    return update.count;
  });
  assert.equal(firstOutcomeWrite, 1, "The first outcome write must update exactly one record.");

  const secondOutcomeWrite = await prisma.decisionRecord.updateMany({
    where: { id: decision.id, outcomeRecordedAt: null },
    data: { outcomeDescription: "This write must not be accepted." },
  });
  assert.equal(secondOutcomeWrite.count, 0, "A second outcome write must be rejected by the compare-and-set guard.");

  const persistedRecord = await prisma.decisionRecord.findUnique({
    where: { id: decision.id },
    select: { outcomeRecordedAt: true, outcomeAiWasCorrect: true, outcomeHumanWasCorrect: true },
  });
  assert.ok(persistedRecord?.outcomeRecordedAt, "The first observed outcome must be persisted.");
  assert.equal(persistedRecord.outcomeAiWasCorrect, null);
  assert.equal(persistedRecord.outcomeHumanWasCorrect, null);

  const auditCount = await prisma.adminAuditLog.count({
    where: { id: { in: auditLogIds }, targetId: decision.id },
  });
  assert.equal(auditCount, 2, "Creation and outcome must each have an immutable audit entry.");

  console.info("Decision accountability PostgreSQL integration verification passed.");
}

async function cleanIntegrationRows(): Promise<void> {
  const userId = integrationUserId;
  if (!userId) return;
  await prisma.$transaction(async (transaction) => {
    if (auditLogIds.length > 0) {
      await transaction.adminAuditLog.deleteMany({ where: { id: { in: auditLogIds } } });
    }
    if (decisionRecordId) {
      await transaction.decisionRecord.delete({ where: { id: decisionRecordId } });
    }
    await transaction.user.delete({ where: { id: userId } });
  });
}

void verifyDecisionAccountabilityPersistence()
  .then(cleanIntegrationRows)
  .then(() => process.exitCode = 0)
  .catch(async (error: unknown) => {
    console.error("Decision accountability PostgreSQL integration verification failed.", error instanceof Error ? error.message : "unknown error");
    try {
      await cleanIntegrationRows();
    } catch {
      console.error("Integration verification cleanup failed; inspect only rows using the integration-decision- email prefix.");
    }
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
