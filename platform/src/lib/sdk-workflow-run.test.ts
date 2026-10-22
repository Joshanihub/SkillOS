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

test("SDK preserves approval gates and does not dispatch an unapproved run", async (context) => {
  enableWorkflowExecution();
  let createdRun: { data: { status: string; events: { create: { type: string } } } } | undefined;
  overrideMethod(context, prisma.workflow, "findFirst", async () => ({
    id: "workflow-approval",
    status: "ready",
    requiresApproval: true,
  }));
  overrideMethod(context, prisma.workflowRun, "count", async () => 0);
  overrideMethod(context, prisma.workflowRun, "create", async (args: unknown) => {
    createdRun = args as typeof createdRun;
    return { id: "run-awaiting-approval", createdAt: new Date("2026-10-22T00:00:00.000Z") };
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
  overrideMethod(context, prisma.workflowRun, "count", async () => 0);
  overrideMethod(context, prisma.workflowRun, "create", async () => ({
    id: "run-queued",
    createdAt: new Date("2026-10-22T00:00:00.000Z"),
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
