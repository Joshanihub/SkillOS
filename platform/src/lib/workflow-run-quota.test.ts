import assert from "node:assert/strict";
import { test } from "node:test";
import { prisma } from "./prisma";
import {
  createWorkflowRunWithinQuota,
  createWorkflowRunQuotaChecker,
  MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY,
  utcDayStart,
  WorkflowRunQuotaUnavailableError,
} from "./workflow-run-quota";

const fixedNow = new Date("2026-10-22T23:59:59.999Z");

function workflowRunCreateData(userId: string, runNumber: number): {
  workflowId: string;
  initiatedBy: string;
  status: string;
  input: string;
  events: { create: { type: string; message: string } };
} {
  return {
    workflowId: `workflow-${runNumber}`,
    initiatedBy: userId,
    status: "queued",
    input: "{}",
    events: { create: { type: "queued", message: "Run queued for testing." } },
  };
}

function overrideTransaction(
  context: { after: (callback: () => void) => void },
  implementation: (operation: (transaction: unknown) => Promise<unknown>) => Promise<unknown>,
): void {
  const descriptor = Object.getOwnPropertyDescriptor(prisma, "$transaction");
  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    enumerable: true,
    writable: true,
    value: implementation,
  });
  context.after(() => {
    if (descriptor) Object.defineProperty(prisma, "$transaction", descriptor);
    else Reflect.deleteProperty(prisma, "$transaction");
  });
}

test("workflow quota counts only runs from the current UTC day", async () => {
  let received: { userId: string; dayStart: Date } | undefined;
  const check = createWorkflowRunQuotaChecker(async (userId, dayStart) => {
    received = { userId, dayStart };
    return MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY - 1;
  }, () => fixedNow);

  assert.deepEqual(await check("owner-1"), { allowed: true });
  assert.equal(received?.userId, "owner-1");
  assert.equal(received?.dayStart.toISOString(), "2026-10-22T00:00:00.000Z");
});

test("workflow quota denies the exact limit and higher counts", async () => {
  const checkAtLimit = createWorkflowRunQuotaChecker(async () => MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY, () => fixedNow);
  const checkAboveLimit = createWorkflowRunQuotaChecker(async () => MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY + 1, () => fixedNow);

  const atLimit = await checkAtLimit("owner-1");
  assert.equal(atLimit.allowed, false);
  if (!atLimit.allowed) assert.match(atLimit.reason, /50 runs per day/);
  assert.equal((await checkAboveLimit("owner-1")).allowed, false);
});

test("workflow quota fails closed when its database read fails", async () => {
  const check = createWorkflowRunQuotaChecker(async () => {
    throw new Error("database unavailable");
  }, () => fixedNow);

  await assert.rejects(check("owner-1"), (error: unknown) => {
    assert.ok(error instanceof WorkflowRunQuotaUnavailableError);
    assert.match(error.message, /could not be verified/);
    assert.equal((error as Error & { cause?: Error }).cause?.message, "database unavailable");
    return true;
  });
});

test("workflow quota rejects invalid count and missing owner inputs", async () => {
  const invalidCount = createWorkflowRunQuotaChecker(async () => Number.NaN, () => fixedNow);
  await assert.rejects(invalidCount("owner-1"), WorkflowRunQuotaUnavailableError);

  const check = createWorkflowRunQuotaChecker(async () => 0, () => fixedNow);
  await assert.rejects(check(" "), /user ID is required/i);
});

test("UTC day boundary is explicit and rejects invalid clocks", () => {
  assert.equal(utcDayStart(new Date("2026-10-23T00:00:00.000Z")).toISOString(), "2026-10-23T00:00:00.000Z");
  assert.throws(() => utcDayStart(new Date(Number.NaN)), /valid date/i);
});

test("atomic workflow quota serializes concurrent creates at the per-owner daily limit", async (context) => {
  let committedRuns = 0;
  let lockTail = Promise.resolve();
  let createCount = 0;

  overrideTransaction(context, async (operation) => {
    let releaseLock: (() => void) | undefined;
    const transaction = {
      $queryRaw: async () => {
        const previous = lockTail;
        let unlockCurrent!: () => void;
        lockTail = new Promise<void>((resolve) => { unlockCurrent = resolve; });
        await previous;
        releaseLock = unlockCurrent;
        return [];
      },
      workflowRun: {
        count: async () => committedRuns,
        create: async () => {
          committedRuns += 1;
          createCount += 1;
          return { id: `run-${createCount}`, createdAt: fixedNow, events: [] };
        },
      },
    };
    try {
      return await operation(transaction);
    } finally {
      releaseLock?.();
    }
  });

  const attempts = await Promise.all(Array.from({ length: 55 }, (_, runNumber) =>
    createWorkflowRunWithinQuota({
      userId: "owner-race",
      createData: workflowRunCreateData("owner-race", runNumber),
      now: fixedNow,
    })
  ));

  assert.equal(attempts.filter((attempt) => attempt.allowed).length, MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY);
  assert.equal(attempts.filter((attempt) => !attempt.allowed).length, 5);
  assert.equal(committedRuns, MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY);
  assert.equal(createCount, MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY);
});

test("atomic workflow quota blocks missing owners and propagates unavailable quota storage", async (context) => {
  let transactionStarted = false;
  overrideTransaction(context, async () => {
    transactionStarted = true;
    throw new Error("database unavailable");
  });

  await assert.rejects(
    createWorkflowRunWithinQuota({ userId: " ", createData: workflowRunCreateData(" ", 1), now: fixedNow }),
    /user ID is required/i,
  );
  assert.equal(transactionStarted, false);

  await assert.rejects(
    createWorkflowRunWithinQuota({ userId: "owner-1", createData: workflowRunCreateData("owner-1", 1), now: fixedNow }),
    /database unavailable/,
  );
});

test("atomic workflow quota rejects a run payload for a different initiator", async (context) => {
  let transactionStarted = false;
  overrideTransaction(context, async () => {
    transactionStarted = true;
    return null;
  });

  await assert.rejects(
    createWorkflowRunWithinQuota({ userId: "owner-1", createData: workflowRunCreateData("owner-2", 1), now: fixedNow }),
    /owner must match the run initiator/i,
  );
  assert.equal(transactionStarted, false);
});
