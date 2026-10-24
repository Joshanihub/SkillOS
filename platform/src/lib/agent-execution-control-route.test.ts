import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { AgentCoordinatorError } from "./agent-coordinator";
import {
  createAgentExecutionControlPatchHandler,
  type AgentExecutionControlAction,
  type AgentExecutionControlRouteDependencies,
} from "./agent-execution-control-route";
import { PATCH } from "../app/api/orgs/[orgId]/agents/[agentId]/executions/[executionId]/route";

const ROUTE_PARAMS = {
  orgId: "org-1",
  agentId: "agent-1",
  executionId: "execution-1",
};

interface TestSetupOptions {
  role?: string;
  joinedAt?: Date | null;
  membershipExists?: boolean;
  seatExists?: boolean;
  executionExists?: boolean;
  initialStatus?: string;
  failAuditCreate?: boolean;
  failAuditUpdate?: boolean;
  controlError?: Error;
  unexpectedControlError?: Error;
}

function createTestSetup(options: TestSetupOptions = {}) {
  const auditCreates: Parameters<AgentExecutionControlRouteDependencies["createAuditEvent"]>[0][] = [];
  const auditUpdates: Array<{
    eventId: string;
    input: Parameters<AgentExecutionControlRouteDependencies["updateAuditEvent"]>[1];
  }> = [];
  const calls: string[] = [];
  const scopedLookups: string[] = [];
  const loggedErrors: string[] = [];

  const dependencies: AgentExecutionControlRouteDependencies = {
    authenticate: async () => ({ user: { id: "actor-1" } }),
    findMembership: async (userId, orgId) => {
      scopedLookups.push(`membership:${userId}:${orgId}`);
      return options.membershipExists === false
        ? null
        : { role: options.role ?? "owner", joinedAt: options.joinedAt ?? new Date("2026-10-23T00:00:00.000Z") };
    },
    findSeat: async (agentId, orgId) => {
      scopedLookups.push(`seat:${agentId}:${orgId}`);
      return options.seatExists === false
        ? null
        : { id: agentId, userId: "agent-owner", orgId };
    },
    findExecution: async (executionId, agentId) => {
      scopedLookups.push(`execution:${executionId}:${agentId}`);
      return options.executionExists === false
        ? null
        : { id: executionId, status: options.initialStatus ?? "running" };
    },
    createAuditEvent: async (input) => {
      if (options.failAuditCreate) throw new Error("database unavailable");
      auditCreates.push(input);
      return { id: "audit-1" };
    },
    updateAuditEvent: async (eventId, input) => {
      if (options.failAuditUpdate) throw new Error("database unavailable");
      auditUpdates.push({ eventId, input });
    },
    pauseExecution: async (_executionId, _userId, reason) => {
      calls.push("pause");
      if (options.controlError) throw options.controlError;
      if (options.unexpectedControlError) throw options.unexpectedControlError;
      return { id: "execution-1", status: "pausing", pausedReason: reason ?? "User-initiated pause" };
    },
    resumeExecution: async () => {
      calls.push("resume");
      if (options.controlError) throw options.controlError;
      if (options.unexpectedControlError) throw options.unexpectedControlError;
      return { id: "execution-1", status: "pending", pausedReason: null };
    },
    terminateExecution: async (_executionId, _userId, reason) => {
      calls.push("terminate");
      if (options.controlError) throw options.controlError;
      if (options.unexpectedControlError) throw options.unexpectedControlError;
      return { id: "execution-1", status: "terminating", pausedReason: reason ?? "Waiting for active provider call" };
    },
    logError: (event) => loggedErrors.push(event),
  };

  const handler = createAgentExecutionControlPatchHandler(dependencies);
  const invoke = async (body: string, headers?: HeadersInit) => handler(
    new Request("http://localhost:3000/api/orgs/org-1/agents/agent-1/executions/execution-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...Object.fromEntries(new Headers(headers)) },
      body,
    }),
    { params: Promise.resolve(ROUTE_PARAMS) },
  );

  return { auditCreates, auditUpdates, calls, scopedLookups, loggedErrors, dependencies, handler, invoke };
}

test("actual execution-control route rejects unauthenticated callers before processing the action", async () => {
  const response = await PATCH(new NextRequest("http://localhost:3000/api/orgs/org-1/agents/agent-1/executions/execution-1", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "terminate" }),
  }), {
    params: Promise.resolve(ROUTE_PARAMS),
  });

  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).code, "UNAUTHORIZED");
});

for (const scenario of [
  { action: "pause" as const, before: "running", after: "pausing", reason: "Pause after this provider call" },
  { action: "resume" as const, before: "paused", after: "pending", reason: undefined },
  { action: "terminate" as const, before: "running", after: "terminating", reason: "Stop after this provider call" },
]) {
  test(`owner ${scenario.action} control records actor, action, state, and audit outcome`, async () => {
    const setup = createTestSetup({ initialStatus: scenario.before });
    const response = await setup.invoke(JSON.stringify({ action: scenario.action, reason: scenario.reason }));
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.equal(payload.status, scenario.after);
    assert.equal(payload.auditEventId, "audit-1");
    assert.equal(payload.actionOutcome, "applied");
    assert.equal(payload.auditOutcomeRecorded, true);
    if (scenario.action === "pause") {
      assert.match(payload.message, /every 2 seconds/);
      assert.match(payload.message, /may still be billed/);
    } else if (scenario.action === "resume") {
      assert.match(payload.message, /saved provider response is reused/);
      assert.match(payload.message, /original input starts a new provider call/);
    } else {
      assert.match(payload.message, /every 2 seconds/);
      assert.match(payload.message, /may still be billed/);
    }
    assert.deepEqual(setup.calls, [scenario.action]);
    assert.equal(setup.auditCreates.length, 1);
    assert.deepEqual(setup.auditCreates[0], {
      orgId: "org-1",
      actorUserId: "actor-1",
      action: `organization.agent_execution.${scenario.action}_requested`,
      targetType: "agent_execution",
      targetId: "execution-1",
      details: {
        requestedAction: scenario.action,
        statusBefore: scenario.before,
        reason: scenario.reason ?? null,
        outcome: "requested",
        requestedAt: setup.auditCreates[0].details.requestedAt,
      },
    });
    assert.equal(setup.auditUpdates.length, 1);
    assert.equal(setup.auditUpdates[0].eventId, "audit-1");
    assert.equal(setup.auditUpdates[0].input.action, `organization.agent_execution.${scenario.action}_applied`);
    assert.equal(setup.auditUpdates[0].input.details.statusAfter, scenario.after);
    assert.equal(setup.auditUpdates[0].input.details.outcome, "applied");
  });
}

test("ordinary organization members cannot control an agent execution", async () => {
  const setup = createTestSetup({ role: "member" });
  const response = await setup.invoke(JSON.stringify({ action: "pause" }));

  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "FORBIDDEN");
  assert.deepEqual(setup.calls, []);
  assert.deepEqual(setup.auditCreates, []);
});

test("cross-organization membership denial stops before seat and execution lookup", async () => {
  const setup = createTestSetup({ membershipExists: false });
  const response = await setup.invoke(JSON.stringify({ action: "terminate" }));

  assert.equal(response.status, 403);
  assert.deepEqual(setup.calls, []);
  assert.deepEqual(setup.auditCreates, []);
  assert.deepEqual(setup.scopedLookups, ["membership:actor-1:org-1"]);
});

test("execution identifiers outside the requested agent scope are not found", async () => {
  const setup = createTestSetup({ executionExists: false });
  const response = await setup.invoke(JSON.stringify({ action: "pause" }));

  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, "EXECUTION_NOT_FOUND");
  assert.deepEqual(setup.calls, []);
  assert.deepEqual(setup.auditCreates, []);
  assert.deepEqual(setup.scopedLookups, [
    "membership:actor-1:org-1",
    "seat:agent-1:org-1",
    "execution:execution-1:agent-1",
  ]);
});

test("malformed and oversized requests are rejected before authorization side effects", async () => {
  const malformed = createTestSetup();
  const malformedResponse = await malformed.invoke("{broken-json");
  assert.equal(malformedResponse.status, 422);
  assert.deepEqual(malformed.auditCreates, []);

  const oversized = createTestSetup();
  const oversizedResponse = await oversized.invoke(
    JSON.stringify({ action: "terminate", reason: "x".repeat(3_000) }),
    { "Content-Length": "3000" },
  );
  assert.equal(oversizedResponse.status, 413);
  assert.deepEqual(oversized.auditCreates, []);
});

test("audit write failure prevents execution control from being applied", async () => {
  const setup = createTestSetup({ failAuditCreate: true });
  const response = await setup.invoke(JSON.stringify({ action: "terminate" }));

  assert.equal(response.status, 503);
  const payload = await response.json();
  assert.equal(payload.code, "AUDIT_EVENT_UNAVAILABLE");
  assert.equal(payload.actionOutcome, "not_applied");
  assert.deepEqual(setup.calls, []);
  assert.deepEqual(setup.loggedErrors, ["audit_request_write_failed"]);
});

test("coordinator rejection is recorded with the failed outcome", async () => {
  const setup = createTestSetup({ controlError: new AgentCoordinatorError("Execution is no longer running.", "INVALID_EXECUTION_STATUS") });
  const response = await setup.invoke(JSON.stringify({ action: "pause" }));
  const payload = await response.json();

  assert.equal(response.status, 409);
  assert.equal(payload.code, "INVALID_EXECUTION_STATUS");
  assert.equal(payload.actionOutcome, "rejected");
  assert.equal(payload.auditOutcomeRecorded, true);
  assert.equal(setup.auditUpdates[0].input.action, "organization.agent_execution.pause_rejected");
  assert.equal(setup.auditUpdates[0].input.details.errorCode, "INVALID_EXECUTION_STATUS");
});

test("resume checkpoint errors are actionable conflicts and are audited as rejected", async () => {
  const setup = createTestSetup({
    initialStatus: "paused",
    controlError: new AgentCoordinatorError(
      "The provider response could not be verified. Review this run before starting another.",
      "RESPONSE_CHECKPOINT_FAILED",
    ),
  });
  const response = await setup.invoke(JSON.stringify({ action: "resume" }));
  const payload = await response.json();

  assert.equal(response.status, 409);
  assert.equal(payload.code, "RESPONSE_CHECKPOINT_FAILED");
  assert.equal(payload.actionOutcome, "rejected");
  assert.equal(setup.auditUpdates[0].input.details.errorCode, "RESPONSE_CHECKPOINT_FAILED");
});

test("audit outcome write failure reports that the execution action was applied", async () => {
  const setup = createTestSetup({ failAuditUpdate: true });
  const response = await setup.invoke(JSON.stringify({ action: "terminate" }));
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.status, "terminating");
  assert.equal(payload.auditOutcomeRecorded, false);
  assert.equal(typeof payload.auditWarning, "string");
  assert.deepEqual(setup.calls, ["terminate"]);
  assert.deepEqual(setup.loggedErrors, ["audit_outcome_update_failed"]);
});

test("unexpected coordinator failure records an unknown outcome instead of claiming rejection", async () => {
  const setup = createTestSetup({ unexpectedControlError: new Error("connection lost after dispatch") });
  const response = await setup.invoke(JSON.stringify({ action: "resume" }));
  const payload = await response.json();

  assert.equal(response.status, 503);
  assert.equal(payload.code, "EXECUTION_CONTROL_UNAVAILABLE");
  assert.equal(payload.actionOutcome, "unknown");
  assert.equal(payload.auditOutcomeRecorded, true);
  assert.equal(setup.auditUpdates[0].input.action, "organization.agent_execution.resume_outcome_unknown");
  assert.equal(setup.auditUpdates[0].input.details.outcome, "outcome_unknown");
});
