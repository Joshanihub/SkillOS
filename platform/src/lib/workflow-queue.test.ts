import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkflowQueueDispatcher, createWorkflowQueueEvent } from "./workflow-queue";

test("workflow queue events use a stable run-scoped id for provider deduplication", () => {
  assert.deepEqual(createWorkflowQueueEvent("run-123"), {
    id: "workflow-run-run-123",
    name: "workflow/run.queued",
    data: { runId: "run-123" },
  });
});

test("workflow queue dispatch reports accepted events without touching failure state", async () => {
  let failureUpdates = 0;
  const dispatch = createWorkflowQueueDispatcher({
    send: async () => ({ ids: ["event-1"] }),
    failIfQueued: async () => { failureUpdates++; return true; },
    getStatus: async () => "queued",
  });

  assert.deepEqual(await dispatch("run-1"), { state: "dispatched" });
  assert.equal(failureUpdates, 0);
});

test("workflow queue dispatch marks an unclaimed run failed when send is rejected", async () => {
  let failureMessage = "";
  const observed: { failedAt?: Date; failureMessage?: string } = {};
  const dispatch = createWorkflowQueueDispatcher({
    send: async () => { throw new TypeError("provider request failed"); },
    failIfQueued: async (_runId, at, message) => { observed.failedAt = at; observed.failureMessage = message; return true; },
    getStatus: async () => "failed",
  });

  const outcome = await dispatch("run-2");
  assert.equal(outcome.state, "failed");
  assert.equal(outcome.errorType, "TypeError");
  assert.ok(observed.failedAt instanceof Date);
  assert.match(observed.failureMessage ?? "", /could not accept this run/i);
});

test("workflow queue dispatch does not overwrite a run already claimed by a worker", async () => {
  let statusRead = false;
  const dispatch = createWorkflowQueueDispatcher({
    send: async () => { throw new Error("acknowledgement lost"); },
    failIfQueued: async () => false,
    getStatus: async () => { statusRead = true; return "running"; },
  });

  assert.deepEqual(await dispatch("run-3"), {
    state: "already_claimed",
    runStatus: "running",
    errorType: "Error",
  });
  assert.equal(statusRead, true);
});

test("workflow queue dispatch reports unknown state when recovery storage also fails", async () => {
  const dispatch = createWorkflowQueueDispatcher({
    send: async () => { throw new Error("send failed"); },
    failIfQueued: async () => { throw new Error("database unavailable"); },
    getStatus: async () => "queued",
  });

  assert.deepEqual(await dispatch("run-4"), { state: "unknown", errorType: "Error" });
});
