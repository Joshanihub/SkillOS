import { test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../prisma";
import {
  recordActivationTelemetry,
  getSkillActivationCount,
  batchGetSkillActivationCounts,
  getTelemetryBufferStatus,
  flushTelemetryBatch,
  resetTelemetryStateForTesting,
} from "./activation-stream";

test("activation telemetry buffers events and tracks in-memory deltas", async () => {
  resetTelemetryStateForTesting();

  await recordActivationTelemetry({
    skillName: "browser_interaction",
    userId: "test-user-1",
    source: "mcp",
  });

  await recordActivationTelemetry({
    skillName: "browser_interaction",
    userId: "test-user-1",
    source: "mcp",
  });

  await recordActivationTelemetry({
    skillName: "postgres_db",
    userId: "test-user-2",
    source: "mcp",
  });

  const status = getTelemetryBufferStatus();
  assert.equal(status.queued, 3);
  assert.equal(status.totalRecorded, 3);
  assert.equal(status.activeSkillDeltas, 2);

  const browserCount = await getSkillActivationCount("browser_interaction");
  assert.ok(browserCount >= 2);

  const counts = await batchGetSkillActivationCounts([
    "browser_interaction",
    "postgres_db",
    "unregistered_skill",
  ]);

  assert.ok((counts.get("browser_interaction") ?? 0) >= 2);
  assert.ok((counts.get("postgres_db") ?? 0) >= 1);
  assert.equal(counts.get("unregistered_skill"), 0);

  resetTelemetryStateForTesting();
});

test("flushTelemetryBatch handles empty buffer gracefully", async () => {
  resetTelemetryStateForTesting();
  const res = await flushTelemetryBatch();
  assert.equal(res.flushed, 0);
  resetTelemetryStateForTesting();
});

test("immediate and buffered writes deduplicate the same activation event ID", async () => {
  resetTelemetryStateForTesting();
  const eventId = "activation-event-idempotency-test";
  const persistedEvents = new Map<string, { userId: string; skillName: string }>();
  type ActivationDelegate = {
    create: (args: { data: { id: string; userId: string; skillName: string; source: string; createdAt?: Date } }) => Promise<unknown>;
    createMany: (args: { data: Array<{ id: string; userId: string; skillName: string; source: string; createdAt?: Date }>; skipDuplicates?: boolean }) => Promise<unknown>;
  };
  type SkillDelegate = { updateMany: (...args: unknown[]) => Promise<unknown> };
  const activationDelegate = prisma.skillActivation as unknown as ActivationDelegate;
  const skillDelegate = prisma.skill as unknown as SkillDelegate;
  const originalCreate = activationDelegate.create;
  const originalCreateMany = activationDelegate.createMany;
  const originalSkillUpdateMany = skillDelegate.updateMany;

  activationDelegate.create = async ({ data }) => {
    persistedEvents.set(data.id, { userId: data.userId, skillName: data.skillName });
    return { id: data.id };
  };
  activationDelegate.createMany = async ({ data, skipDuplicates }) => {
    for (const event of data) {
      if (persistedEvents.has(event.id) && skipDuplicates) continue;
      persistedEvents.set(event.id, { userId: event.userId, skillName: event.skillName });
    }
    return { count: data.length };
  };
  skillDelegate.updateMany = async () => ({ count: 1 });

  try {
    await activationDelegate.create({
      data: { id: eventId, userId: "idempotency-test-user", skillName: "software_architect", source: "mcp" },
    });
    await recordActivationTelemetry({
      id: eventId,
      userId: "idempotency-test-user",
      skillName: "software_architect",
      source: "mcp",
    });

    const flush = await flushTelemetryBatch();
    assert.equal(flush.flushed, 1);
    assert.equal(persistedEvents.size, 1);
    assert.deepEqual(persistedEvents.get(eventId), {
      userId: "idempotency-test-user",
      skillName: "software_architect",
    });
  } finally {
    activationDelegate.create = originalCreate;
    activationDelegate.createMany = originalCreateMany;
    skillDelegate.updateMany = originalSkillUpdateMany;
    resetTelemetryStateForTesting();
  }
});
