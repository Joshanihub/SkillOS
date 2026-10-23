import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { inngest } from "./inngest/client";
import { prisma } from "./prisma";
import { SkillOSClient, SkillOSError } from "./sdk";

const originalEnvironment = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnvironment };
});

function enableWorkflowExecution(): void {
  Reflect.set(process.env, "NODE_ENV", "development");
  process.env.WORKFLOW_EXECUTION_ENABLED = "true";
  process.env.WORKER_SECRET = "sdk-test-worker-secret";
  process.env.MCP_SERVER_URL = "http://localhost:3000/api/mcp";
  process.env.AUTH_SECRET = "sdk-workflow-test-secret-with-at-least-32-bytes";
  process.env.OPENAI_API_KEY = "sdk-test-provider-key";
}

const client = new SkillOSClient();

function overrideMethod(
  context: { after: (callback: () => void) => void },
  target: object,
  methodName: string,
  implementation: unknown,
): void {
  const descriptor = Object.getOwnPropertyDescriptor(target, methodName);
  Object.defineProperty(target, methodName, {
    configurable: true,
    enumerable: true,
    writable: true,
    value: implementation,
  });
  context.after(() => {
    if (descriptor) Object.defineProperty(target, methodName, descriptor);
    else Reflect.deleteProperty(target, methodName);
  });
}

function overrideQuotaTransaction(
  context: { after: (callback: () => void) => void },
  createRun: (args: unknown) => Promise<unknown>,
): void {
  const fakeTransaction = {
    $queryRaw: async () => [],
    workflowRun: {
      count: async () => 0,
      create: createRun,
      updateMany: async () => ({ count: 1 }),
    },
    workflow: {
      updateMany: async () => ({ count: 1 }),
    },
    workflowEvent: {
      create: async () => ({ id: "event-1" }),
    },
  };
  overrideMethod(context, prisma, "$transaction", async (operation: unknown) => {
    if (typeof operation !== "function") throw new Error("Expected callback transaction.");
    return (operation as (transaction: unknown) => Promise<unknown>)(fakeTransaction);
  });
}

test("SDK workflow runs are scoped to the requesting owner", async (context) => {
  enableWorkflowExecution();
  let query: { where: { id: string; userId: string } } | undefined;
  overrideMethod(context, prisma.workflow, "findFirst", async (args: unknown) => {
    query = args as typeof query;
    return null;
  });

  await assert.rejects(
    client.runWorkflow({ workflowId: "other-users-workflow", userId: "owner-1" }),
    (error: unknown) => error instanceof SkillOSError && error.code === "WORKFLOW_NOT_FOUND",
  );
  assert.deepEqual(query?.where, { id: "other-users-workflow", userId: "owner-1" });
});

test("SDK refuses to look up or enqueue a workflow when execution is disabled", async (context) => {
  enableWorkflowExecution();
  process.env.WORKFLOW_EXECUTION_ENABLED = "false";
  let workflowLookupCount = 0;
  overrideMethod(context, prisma.workflow, "findFirst", async () => {
    workflowLookupCount += 1;
    return null;
  });

  await assert.rejects(
    client.runWorkflow({ workflowId: "workflow-disabled", userId: "owner-1" }),
    (error: unknown) => error instanceof SkillOSError && error.code === "EXECUTION_DISABLED",
  );
  assert.equal(workflowLookupCount, 0);
});

test("SDK refuses archived and non-runnable workflow states before creating a run", async (context) => {
  enableWorkflowExecution();
  let transactionCount = 0;
  overrideQuotaTransaction(context, async () => {
    transactionCount += 1;
    return { id: "unexpected-run", status: "queued", createdAt: new Date(), events: [] };
  });

  overrideMethod(context, prisma.workflow, "findFirst", async (args: unknown) => {
    const workflowId = (args as { where: { id: string } }).where.id;
    return workflowId === "workflow-archived"
      ? { id: workflowId, status: "archived", requiresApproval: false }
      : { id: workflowId, status: "paused", requiresApproval: false };
  });
  await assert.rejects(
    client.runWorkflow({ workflowId: "workflow-archived", userId: "owner-1" }),
    (error: unknown) => error instanceof SkillOSError && error.code === "WORKFLOW_ARCHIVED",
  );

  await assert.rejects(
    client.runWorkflow({ workflowId: "workflow-paused", userId: "owner-1" }),
    (error: unknown) => error instanceof SkillOSError && error.code === "WORKFLOW_NOT_READY",
  );
  assert.equal(transactionCount, 0);
});

test("SDK preserves approval gates and does not dispatch an unapproved run", async (context) => {
  enableWorkflowExecution();
  let createdRun: { data: { status: string; events: { create: { type: string } } } } | undefined;
  overrideMethod(context, prisma.workflow, "findFirst", async () => ({
    id: "workflow-approval",
    status: "ready",
    requiresApproval: true,
  }));
  overrideQuotaTransaction(context, async (args: unknown) => {
    createdRun = args as typeof createdRun;
    return {
      id: "run-awaiting-approval",
      status: createdRun?.data.status,
      createdAt: new Date("2026-10-22T00:00:00.000Z"),
      events: [],
    };
  });
  overrideMethod(context, inngest, "send", async () => {
    throw new Error("approval-gated run must not be dispatched");
  });

  const response = await client.runWorkflow({ workflowId: "workflow-approval", userId: "owner-1" });

  assert.equal(response.status, "awaiting_approval");
  assert.equal(createdRun?.data.status, "awaiting_approval");
  assert.equal(createdRun?.data.events.create.type, "approval_requested");
});

test("SDK dispatches an owner-approved workflow and reports the queued state", async (context) => {
  enableWorkflowExecution();
  let sentEvent: { name: string; data: { runId: string } } | undefined;
  overrideMethod(context, prisma.workflow, "findFirst", async () => ({
    id: "workflow-ready",
    status: "ready",
    requiresApproval: false,
  }));
  overrideQuotaTransaction(context, async (args: unknown) => ({
    id: "run-queued",
    status: (args as { data: { status: string } }).data.status,
    createdAt: new Date("2026-10-22T00:00:00.000Z"),
    events: [],
  }));
  overrideMethod(context, inngest, "send", async (event: unknown) => {
    sentEvent = event as typeof sentEvent;
    return undefined as never;
  });

  const response = await client.runWorkflow({ workflowId: "workflow-ready", userId: "owner-1" });

  assert.equal(response.status, "queued");
  assert.deepEqual(sentEvent, {
    id: "workflow-run-run-queued",
    name: "workflow/run.queued",
    data: { runId: "run-queued" },
  });
});

test("SDK reports a failed queue dispatch instead of claiming the run is queued", async (context) => {
  enableWorkflowExecution();
  overrideMethod(context, prisma.workflow, "findFirst", async () => ({
    id: "workflow-dispatch-failure",
    status: "ready",
    requiresApproval: false,
  }));
  overrideQuotaTransaction(context, async (args: unknown) => ({
    id: "run-dispatch-failure",
    status: (args as { data: { status: string } }).data.status,
    createdAt: new Date("2026-10-22T00:00:00.000Z"),
    events: [],
  }));
  overrideMethod(context, inngest, "send", async () => {
    throw new TypeError("queue unavailable");
  });
  overrideMethod(context, console, "error", () => undefined);

  const response = await client.runWorkflow({ workflowId: "workflow-dispatch-failure", userId: "owner-1" });

  assert.equal(response.status, "failed");
  assert.equal(response.dispatchState, "failed");
});
