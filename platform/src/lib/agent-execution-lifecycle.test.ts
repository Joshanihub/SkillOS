import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAgentExecutionClaimable,
  isInterruptedAgentExecutionRetry,
  isAgentPauseAcknowledged,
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

test("only an Inngest retry with a running record is treated as an interrupted worker", () => {
  assert.equal(isInterruptedAgentExecutionRetry("running", 0), false);
  assert.equal(isInterruptedAgentExecutionRetry("running", 1), true);
  assert.equal(isInterruptedAgentExecutionRetry("running", 2), true);
  assert.equal(isInterruptedAgentExecutionRetry("failed", 1), false);
  assert.equal(isInterruptedAgentExecutionRetry("paused", 1), false);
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
