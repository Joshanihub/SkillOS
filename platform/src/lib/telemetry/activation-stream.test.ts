import { test } from "node:test";
import assert from "node:assert/strict";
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
