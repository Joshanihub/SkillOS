export const AGENT_EXECUTION_CONTROL_POLL_INTERVAL_MS = 2_000;
export const AGENT_EXECUTION_PROVIDER_TIMEOUT_MS = 60_000;

export type AgentExecutionControlAbortReason =
  | "pause_requested"
  | "termination_requested"
  | "execution_state_changed"
  | "control_state_unavailable";

export class AgentExecutionControlAbortError extends Error {
  constructor(readonly reason: AgentExecutionControlAbortReason) {
    super("The provider request was aborted because execution control changed.");
    this.name = "AgentExecutionControlAbortError";
  }
}

export interface AgentExecutionProviderControlParams<Response> {
  readExecutionStatus: () => Promise<string>;
  executeProviderRequest: (signal: AbortSignal) => Promise<Response>;
  pollIntervalMs?: number;
  providerTimeoutMs?: number;
}

/**
 * Run one abortable provider request while polling the durable execution state.
 * A read failure aborts the provider request so an unverified control state
 * cannot leave model work running without an accountable worker.
 */
export async function executeProviderRequestWithAgentControl<Response>(
  params: AgentExecutionProviderControlParams<Response>,
): Promise<Response> {
  const pollIntervalMs = params.pollIntervalMs ?? AGENT_EXECUTION_CONTROL_POLL_INTERVAL_MS;
  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1) {
    throw new RangeError("Agent execution control polling interval must be a positive safe integer.");
  }
  const providerTimeoutMs = params.providerTimeoutMs ?? AGENT_EXECUTION_PROVIDER_TIMEOUT_MS;
  if (!Number.isSafeInteger(providerTimeoutMs) || providerTimeoutMs < 1) {
    throw new RangeError("Agent execution provider timeout must be a positive safe integer.");
  }

  const controller = new AbortController();
  const timeoutController = new AbortController();
  const requestSignal = AbortSignal.any([controller.signal, timeoutController.signal]);
  const timeoutTimer = setTimeout(() => {
    timeoutController.abort(new DOMException("The provider request exceeded its timeout.", "TimeoutError"));
  }, providerTimeoutMs);
  let requestSettled = false;
  let pollInFlight: Promise<void> | null = null;

  const abort = (reason: AgentExecutionControlAbortReason): void => {
    if (!controller.signal.aborted) {
      controller.abort(new AgentExecutionControlAbortError(reason));
    }
  };

  const pollExecutionStatus = async (): Promise<void> => {
    if (requestSettled || controller.signal.aborted) return;

    let status: string;
    try {
      status = await params.readExecutionStatus();
    } catch {
      abort("control_state_unavailable");
      return;
    }

    if (requestSettled || controller.signal.aborted || status === "running") return;
    if (status === "pausing") {
      abort("pause_requested");
    } else if (status === "terminating") {
      abort("termination_requested");
    } else {
      abort("execution_state_changed");
    }
  };

  const pollTimer = setInterval(() => {
    if (pollInFlight || requestSettled || controller.signal.aborted) return;
    pollInFlight = pollExecutionStatus().finally(() => {
      pollInFlight = null;
    });
  }, pollIntervalMs);

  let rejectOnAbort: (() => void) | undefined;
  const abortedRequest = new Promise<never>((_resolve, reject) => {
    rejectOnAbort = () => {
      reject(controller.signal.aborted
        ? controller.signal.reason instanceof AgentExecutionControlAbortError
          ? controller.signal.reason
          : new AgentExecutionControlAbortError("control_state_unavailable")
        : requestSignal.reason);
    };
    if (requestSignal.aborted) {
      rejectOnAbort();
    } else {
      requestSignal.addEventListener("abort", rejectOnAbort, { once: true });
    }
  });

  try {
    const providerRequest = Promise.resolve()
      .then(() => params.executeProviderRequest(requestSignal))
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          throw controller.signal.reason instanceof AgentExecutionControlAbortError
            ? controller.signal.reason
            : new AgentExecutionControlAbortError("control_state_unavailable");
        }
        if (timeoutController.signal.aborted) throw timeoutController.signal.reason;
        throw error;
      });
    return await Promise.race([providerRequest, abortedRequest]);
  } finally {
    requestSettled = true;
    clearInterval(pollTimer);
    clearTimeout(timeoutTimer);
    if (rejectOnAbort) requestSignal.removeEventListener("abort", rejectOnAbort);
  }
}
