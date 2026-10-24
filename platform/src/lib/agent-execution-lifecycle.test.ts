import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AGENT_EXECUTION_ACTIVE_STATUSES,
  canPauseAgentExecution,
  canResumeAgentExecution,
  canTerminateAgentExecution,
  getInterruptedAgentExecutionRecoveryStatus,
  isAgentExecutionClaimable,
  isAgentExecutionPollable,
  isInterruptedAgentExecutionRetry,
  isAgentPauseAcknowledged,
  isAgentExecutionManualRetryBlocked,
  sanitizeAgentExecutionLogs,
  sanitizeAgentExecutionMetadata,
} from "./agent-execution-lifecycle";

test("agent execution can be claimed only when pending or retryable after failure", () => {
  assert.equal(isAgentExecutionClaimable("pending"), true);
  assert.equal(isAgentExecutionClaimable("failed"), true);
  assert.equal(isAgentExecutionClaimable("running"), false);
  assert.equal(isAgentExecutionClaimable("paused"), false);
  assert.equal(isAgentExecutionClaimable("success"), false);
  assert.equal(isAgentExecutionClaimable("terminated"), false);
});

test("only an Inngest retry with an in-progress record is treated as an interrupted worker", () => {
  assert.equal(isInterruptedAgentExecutionRetry("running", 0), false);
  assert.equal(isInterruptedAgentExecutionRetry("running", 1), true);
  assert.equal(isInterruptedAgentExecutionRetry("running", 2), true);
  assert.equal(isInterruptedAgentExecutionRetry("pausing", 1), true);
  assert.equal(isInterruptedAgentExecutionRetry("terminating", 1), true);
  assert.equal(isInterruptedAgentExecutionRetry("failed", 1), false);
  assert.equal(isInterruptedAgentExecutionRetry("paused", 1), false);
});

test("interrupted control requests recover to the status the caller requested", () => {
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("running", 1), "failed");
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("running", 1, true), "paused");
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("running", 2, true), "paused");
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("pausing", 1), "paused");
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("terminating", 1), "terminated");
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("pausing", 0), null);
  assert.equal(getInterruptedAgentExecutionRecoveryStatus("success", 1), null);
});

test("active execution states remain visible and prevent a second run until terminal", () => {
  for (const status of AGENT_EXECUTION_ACTIVE_STATUSES) {
    assert.equal(isAgentExecutionPollable(status), true, `${status} should keep polling active execution state`);
  }
  for (const status of ["success", "failed", "terminated"]) {
    assert.equal(isAgentExecutionPollable(status), false, `${status} should be terminal`);
  }
  assert.equal(isAgentExecutionPollable(null), false);
  assert.equal(isAgentExecutionClaimable("pausing"), false);
  assert.equal(isAgentExecutionClaimable("terminating"), false);
  assert.equal(canPauseAgentExecution("running"), true);
  assert.equal(canPauseAgentExecution("pending"), false);
  assert.equal(canResumeAgentExecution("paused"), true);
  assert.equal(canResumeAgentExecution("pausing"), false);
  assert.equal(canTerminateAgentExecution("terminating"), false);
  assert.equal(canTerminateAgentExecution("running"), true);
});

test("agent execution restart requires a worker-acknowledged pause", () => {
  assert.equal(isAgentPauseAcknowledged("paused", { pauseAcknowledgedAt: "2026-10-22T00:00:00.000Z" }), true);
  assert.equal(isAgentPauseAcknowledged("paused", {}), false);
  assert.equal(isAgentPauseAcknowledged("running", { pauseAcknowledgedAt: "2026-10-22T00:00:00.000Z" }), false);
  assert.equal(isAgentPauseAcknowledged("paused", null), false);
  assert.equal(isAgentPauseAcknowledged("paused", []), false);
});

test("agent execution metadata excludes raw errors and stack traces", () => {
  assert.deepEqual(sanitizeAgentExecutionMetadata({
    errorCode: "MODEL_INVOCATION_FAILED",
    error: "provider returned a credential-like fragment",
    stackTrace: "C:\\internal\\path\\route.ts:42",
    durationMs: 125,
  }), {
    errorCode: "MODEL_INVOCATION_FAILED",
    durationMs: 125,
  });
});

test("agent response persistence failures require an explicit new run instead of automatic replay", () => {
  assert.equal(isAgentExecutionManualRetryBlocked({ automaticRetryDisabled: true }), true);
  assert.equal(isAgentExecutionManualRetryBlocked({ automaticRetryDisabled: false }), false);
  assert.equal(isAgentExecutionManualRetryBlocked({ automaticRetryDisabled: "true" }), false);
  assert.equal(isAgentExecutionManualRetryBlocked(null), false);
  assert.equal(isAgentExecutionManualRetryBlocked([]), false);
});

test("agent execution logs redact failure details and bound returned entries", () => {
  const logs = sanitizeAgentExecutionLogs([
    { timestamp: "2026-10-22T00:00:00.000Z", level: "info", message: "Execution starting", metadata: { inputKeys: ["question"] } },
    { timestamp: "2026-10-22T00:00:01.000Z", level: "error", message: "Model invocation failed: secret detail", metadata: { stackTrace: "internal" } },
    { timestamp: "2026-10-22T00:00:02.000Z", level: "debug", message: "x".repeat(300) },
  ]);

  assert.equal(logs.length, 3);
  assert.equal(logs[1].message, "Execution encountered an error.");
  assert.equal((logs[1].metadata as Record<string, unknown>).stackTrace, undefined);
  assert.equal((logs[2].message as string).length, 240);
});
