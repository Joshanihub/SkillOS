import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { cancelWorkflowRunsBeforePause } from "./workflow-lifecycle";

function fakeTransaction(input: {
  runs: Array<{ id: string; status: string; error?: string }>;
  finalizingCount?: number;
}) {
  const events: Array<{ runId: string; message: string }> = [];
  const attempts: Array<{ runId: string; error: string }> = [];
  const transaction = {
    workflowRun: {
      findMany: async () => input.runs.filter((run) => ["queued", "running", "awaiting_approval"].includes(run.status)).map(({ id }) => ({ id })),
      updateMany: async ({ where, data }: { where: { id: string }; data: { status: string; error: string } }) => {
        const run = input.runs.find((candidate) => candidate.id === where.id);
        if (!run || !["queued", "running", "awaiting_approval"].includes(run.status)) return { count: 0 };
        run.status = data.status;
        run.error = data.error;
        return { count: 1 };
      },
      count: async () => input.finalizingCount ?? 0,
    },
    workflowRunAttempt: {
      updateMany: async ({ where, data }: { where: { runId: string }; data: { error: string } }) => {
        attempts.push({ runId: where.runId, error: data.error });
        return { count: 1 };
      },
    },
    workflowEvent: {
      create: async ({ data }: { data: { runId: string; message: string } }) => {
        events.push({ runId: data.runId, message: data.message });
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { transaction, events, attempts };
}

test("pause cancels queued, running, and approval-pending runs with audit events", async () => {
  const fixture = fakeTransaction({
    runs: [
      { id: "queued-1", status: "queued" },
      { id: "running-1", status: "running" },
      { id: "approval-1", status: "awaiting_approval" },
      { id: "done-1", status: "succeeded" },
    ],
    finalizingCount: 1,
  });

  const result = await cancelWorkflowRunsBeforePause(fixture.transaction, "workflow-1", "Paused by owner.", new Date("2026-10-22T00:00:00.000Z"));

  assert.deepEqual(result, { cancelledCount: 3, alreadyFinalizingCount: 1 });
  assert.deepEqual(fixture.events.map((event) => event.runId), ["queued-1", "running-1", "approval-1"]);
  assert.equal(fixture.attempts.some((attempt) => attempt.runId === "running-1"), true);
  assert.equal(fixture.attempts.some((attempt) => attempt.runId === "done-1"), false);
});

test("pause preserves terminal runs and is safe to repeat", async () => {
  const fixture = fakeTransaction({ runs: [{ id: "cancelled-1", status: "cancelled" }] });

  const first = await cancelWorkflowRunsBeforePause(fixture.transaction, "workflow-1", "Paused by owner.");
  const second = await cancelWorkflowRunsBeforePause(fixture.transaction, "workflow-1", "Paused by owner.");

  assert.deepEqual(first, { cancelledCount: 0, alreadyFinalizingCount: 0 });
  assert.deepEqual(second, { cancelledCount: 0, alreadyFinalizingCount: 0 });
  assert.equal(fixture.events.length, 0);
});
