import assert from "node:assert/strict";
import test from "node:test";
import {
  AgentExecutionControlAbortError,
  executeProviderRequestWithAgentControl,
} from "./agent-execution-provider-control";

function waitForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    const rejectWithReason = () => reject(signal.reason);
    if (signal.aborted) {
      rejectWithReason();
    } else {
      signal.addEventListener("abort", rejectWithReason, { once: true });
    }
  });
}

test("provider result is returned when the request completes before the next control poll", async () => {
  let statusReadCount = 0;
  const response = await executeProviderRequestWithAgentControl({
    readExecutionStatus: async () => {
      statusReadCount += 1;
      return "running";
    },
    executeProviderRequest: async () => "provider response",
    pollIntervalMs: 100,
  });

  assert.equal(response, "provider response");
  assert.equal(statusReadCount, 0);
});

test("pause status aborts the active provider request with a typed control reason", async () => {
  let receivedSignal: AbortSignal | undefined;
  const request = executeProviderRequestWithAgentControl({
    readExecutionStatus: async () => "pausing",
    executeProviderRequest: (signal) => {
      receivedSignal = signal;
      return waitForAbort(signal);
    },
    pollIntervalMs: 5,
  });

  await assert.rejects(request, (error: unknown) => {
    assert.ok(error instanceof AgentExecutionControlAbortError);
    assert.equal(error.reason, "pause_requested");
    return true;
  });
  assert.equal(receivedSignal?.aborted, true);
});

test("termination status aborts the active provider request", async () => {
  const request = executeProviderRequestWithAgentControl({
    readExecutionStatus: async () => "terminating",
    executeProviderRequest: waitForAbort,
    pollIntervalMs: 5,
  });

  await assert.rejects(request, (error: unknown) => {
    assert.ok(error instanceof AgentExecutionControlAbortError);
    assert.equal(error.reason, "termination_requested");
    return true;
  });
});

test("status read failures abort the provider request fail-closed", async () => {
  const request = executeProviderRequestWithAgentControl({
    readExecutionStatus: async () => { throw new Error("database unavailable"); },
    executeProviderRequest: waitForAbort,
    pollIntervalMs: 5,
  });

  await assert.rejects(request, (error: unknown) => {
    assert.ok(error instanceof AgentExecutionControlAbortError);
    assert.equal(error.reason, "control_state_unavailable");
    return true;
  });
});

test("provider requests retain their timeout and abort the provider signal", async () => {
  let receivedSignal: AbortSignal | undefined;
  await assert.rejects(
    executeProviderRequestWithAgentControl({
      readExecutionStatus: async () => "running",
      executeProviderRequest: (signal) => {
        receivedSignal = signal;
        return waitForAbort(signal);
      },
      providerTimeoutMs: 5,
      pollIntervalMs: 100,
    }),
    (error: unknown) => error instanceof DOMException && error.name === "TimeoutError",
  );
  assert.equal(receivedSignal?.aborted, true);
});

test("provider completion does not wait for a pending control-state read", async () => {
  let resolveStatusRead: ((status: string) => void) | undefined;
  const response = await executeProviderRequestWithAgentControl({
    readExecutionStatus: () => new Promise((resolve) => {
      resolveStatusRead = resolve;
    }),
    executeProviderRequest: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return "provider response";
    },
    pollIntervalMs: 5,
  });

  assert.equal(response, "provider response");
  assert.equal(typeof resolveStatusRead, "function");
  resolveStatusRead?.("running");
});

test("invalid polling intervals fail before invoking the provider", async () => {
  let providerCalled = false;
  await assert.rejects(
    executeProviderRequestWithAgentControl({
      readExecutionStatus: async () => "running",
      executeProviderRequest: async () => {
        providerCalled = true;
        return "unexpected";
      },
      pollIntervalMs: 0,
    }),
    RangeError,
  );
  assert.equal(providerCalled, false);
});

test("invalid provider timeouts fail before invoking the provider", async () => {
  let providerCalled = false;
  await assert.rejects(
    executeProviderRequestWithAgentControl({
      readExecutionStatus: async () => "running",
      executeProviderRequest: async () => {
        providerCalled = true;
        return "unexpected";
      },
      providerTimeoutMs: 0,
    }),
    RangeError,
  );
  assert.equal(providerCalled, false);
});
