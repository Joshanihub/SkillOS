import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import {
  evaluateAgentExecutionAnomalies,
  type AgentExecutionAnomalyCounts,
} from "./anomaly-sentry";
import {
  createAnomalySentryGetHandler,
  createAnomalySentryPostHandler,
  type AnomalySentryRouteDependencies,
} from "./anomaly-sentry-route";

const EVALUATED_AT = new Date("2026-10-25T12:00:00.000Z");

function counts(overrides: Partial<AgentExecutionAnomalyCounts> = {}): AgentExecutionAnomalyCounts {
  return {
    baselineExecutionStartCount: 22,
    baselineSuccessCount: 20,
    baselineFailureCount: 2,
    recentSuccessCount: 4,
    recentFailureCount: 1,
    burstExecutionCount: 0,
    ...overrides,
  };
}

test("insufficient history reports unknown and never claims the agent is safe", () => {
  const assessment = evaluateAgentExecutionAnomalies("agent-1", counts({
    baselineSuccessCount: 9,
    baselineFailureCount: 0,
  }), EVALUATED_AT);

  assert.equal(assessment.evidenceStatus, "INSUFFICIENT");
  assert.equal(assessment.isAnomalous, null);
  assert.equal(assessment.recommendedAction, "INSUFFICIENT_DATA");
  assert.equal(assessment.containmentApplied, false);
});

test("steady persisted outcomes report only that the checked metrics have no signal", () => {
  const assessment = evaluateAgentExecutionAnomalies("agent-1", counts(), EVALUATED_AT);

  assert.equal(assessment.evidenceStatus, "SUFFICIENT");
  assert.equal(assessment.isAnomalous, false);
  assert.equal(assessment.recommendedAction, "NO_SIGNAL_IN_CHECKED_METRICS");
  assert.match(assessment.assessmentScope, /Prompts, tool capabilities/);
});

test("an execution burst above the historical baseline requires manual review", () => {
  const assessment = evaluateAgentExecutionAnomalies("agent-1", counts({
    burstExecutionCount: 5,
  }), EVALUATED_AT);

  assert.equal(assessment.isAnomalous, true);
  assert.equal(assessment.recommendedAction, "MANUAL_REVIEW");
  assert.deepEqual(assessment.flags, ["EXECUTION_BURST_ABOVE_HISTORICAL_BASELINE"]);
  assert.equal(assessment.containmentApplied, false);
});

test("historical paused and terminated runs count toward the burst baseline", () => {
  const assessment = evaluateAgentExecutionAnomalies("agent-1", counts({
    baselineExecutionStartCount: 30_000,
    burstExecutionCount: 10,
  }), EVALUATED_AT);

  assert.equal(assessment.isAnomalous, false);
  assert.equal(assessment.metrics.baseline.executionStartCount, 30_000);
});

test("large recent failure-rate increase requires manual review", () => {
  const assessment = evaluateAgentExecutionAnomalies("agent-1", counts({
    baselineSuccessCount: 19,
    baselineFailureCount: 1,
    recentSuccessCount: 2,
    recentFailureCount: 8,
  }), EVALUATED_AT);

  assert.equal(assessment.isAnomalous, true);
  assert.ok(assessment.flags.includes("RECENT_FAILURE_RATE_SPIKE"));
  assert.equal(assessment.metrics.baseline.failureRate, 0.05);
  assert.equal(assessment.metrics.recentOutcomes.failureRate, 0.8);
});

test("invalid counts and dates are rejected instead of producing an assessment", () => {
  assert.throws(() => evaluateAgentExecutionAnomalies("agent-1", counts({ burstExecutionCount: -1 }), EVALUATED_AT), /non-negative safe integer/);
  assert.throws(() => evaluateAgentExecutionAnomalies("agent-1", counts(), new Date(Number.NaN)), /valid date/);
});

interface RouteSetupOptions {
  authenticated?: boolean;
  accessible?: boolean;
  counts?: AgentExecutionAnomalyCounts;
  failAccess?: boolean;
  failRead?: boolean;
}

function setupRoute(options: RouteSetupOptions = {}) {
  const calls: string[] = [];
  const logged: string[] = [];
  const dependencies: AnomalySentryRouteDependencies = {
    authenticate: async () => {
      calls.push("authenticate");
      return options.authenticated === false ? null : { user: { id: "user-1" } };
    },
    findAccessibleAgent: async (agentId, userId) => {
      calls.push(`access:${agentId}:${userId}`);
      if (options.failAccess) throw new Error("database details must not be returned");
      return options.accessible === false ? null : { id: agentId };
    },
    readExecutionCounts: async (agentId) => {
      calls.push(`read:${agentId}`);
      if (options.failRead) throw new Error("database details must not be returned");
      return options.counts ?? counts();
    },
    logError: (event, _requestId, errorType) => logged.push(`${event}:${errorType}`),
    now: () => EVALUATED_AT,
  };
  const get = createAnomalySentryGetHandler(dependencies);
  const post = createAnomalySentryPostHandler();
  const request = (path = "?agentId=agent-1") => new NextRequest(`https://skillos.example/api/agent-passport/anomaly-sentry${path}`);
  return { calls, logged, get, post, request };
}

test("route requires authentication before access or evidence reads", async () => {
  const setup = setupRoute({ authenticated: false });
  const response = await setup.get(setup.request());

  assert.equal(response.status, 401);
  assert.deepEqual(setup.calls, ["authenticate"]);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("route returns not-found for inaccessible seats and does not read their execution history", async () => {
  const setup = setupRoute({ accessible: false });
  const response = await setup.get(setup.request());

  assert.equal(response.status, 404);
  assert.deepEqual(setup.calls, ["authenticate", "access:agent-1:user-1"]);
});

test("route rejects malformed IDs before querying agent or execution data", async () => {
  const setup = setupRoute();
  const response = await setup.get(setup.request("?agentId=agent-1%2Fother"));

  assert.equal(response.status, 400);
  assert.deepEqual(setup.calls, ["authenticate"]);
});

test("route returns owner-scoped database evidence with an explicit limited scope", async () => {
  const setup = setupRoute({ counts: counts({ burstExecutionCount: 5 }) });
  const response = await setup.get(setup.request());
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/i);
  assert.equal(payload.agentId, "agent-1");
  assert.equal(payload.recommendedAction, "MANUAL_REVIEW");
  assert.equal(payload.containmentApplied, false);
  assert.deepEqual(setup.calls, ["authenticate", "access:agent-1:user-1", "read:agent-1"]);
});

test("route fails closed with a sanitized service error when access or evidence cannot be checked", async () => {
  const accessSetup = setupRoute({ failAccess: true });
  const accessResponse = await accessSetup.get(accessSetup.request());
  assert.equal(accessResponse.status, 503);
  assert.equal((await accessResponse.json()).code, "AGENT_ACCESS_UNAVAILABLE");
  assert.deepEqual(accessSetup.logged, ["agent_access_check_failed:Error"]);

  const readSetup = setupRoute({ failRead: true });
  const readResponse = await readSetup.get(readSetup.request());
  assert.equal(readResponse.status, 503);
  const body = await readResponse.text();
  assert.match(body, /ANOMALY_EVIDENCE_UNAVAILABLE/);
  assert.doesNotMatch(body, /database details/);
  assert.deepEqual(readSetup.logged, ["execution_metrics_query_failed:Error"]);
});

test("POST is read-only and rejects caller-submitted telemetry without reading the request body", async () => {
  let bodyRead = false;
  const request = {
    json: async () => {
      bodyRead = true;
      throw new Error("request body should not be read");
    },
  } as unknown as Request;
  const response = await setupRoute().post(request);

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
  assert.equal(bodyRead, false);
  assert.equal((await response.json()).code, "READ_ONLY_ENDPOINT");
});
