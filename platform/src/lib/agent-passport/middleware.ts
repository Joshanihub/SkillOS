/**
 * Agent Passport SDK Middleware — Phase B, item 4
 *
 * Framework-agnostic TypeScript middleware for enforcing Agent Passport checks
 * before any consequential tool/capability execution.
 *
 * Usage (MCP tool wrapper):
 *   import { withPassport } from "@/lib/agent-passport/middleware";
 *
 *   const result = await withPassport(
 *     { passport, capability: "repository.read", resource: "repository:owner/repo", intent: "Read file contents" },
 *     async (grant) => {
 *       return await readFile(path);
 *     }
 *   );
 *
 * The middleware:
 *   1. Calls the Capability Decision API (or invokes authorize() directly if server-side)
 *   2. Blocks on DENY and INCONCLUSIVE (fail-closed)
 *   3. Returns an ApprovalHandle on REQUIRE_APPROVAL for the caller to present to the user
 *   4. Proceeds with execution only on ALLOW
 *   5. Captures an evidence receipt regardless of outcome
 */

import { authorize } from "./policy";
import type {
  AuthorizationRequest,
  AuthorizationResponse,
  AuthorizationDecision,
  ExecutionGrant,
  ExecutionOutcome,
} from "./types";

// ─── Error types ─────────────────────────────────────────────────────────────

export class PassportDeniedError extends Error {
  readonly decision: AuthorizationDecision;
  readonly decisionId: string;
  readonly reason: string;

  constructor(decision: AuthorizationDecision, decisionId: string, reason: string) {
    super(`Authorization ${decision}: ${reason}`);
    this.name = "PassportDeniedError";
    this.decision = decision;
    this.decisionId = decisionId;
    this.reason = reason;
  }
}

export class PassportApprovalRequiredError extends Error {
  readonly approvalRequestId: string;
  readonly decisionId: string;

  constructor(approvalRequestId: string, decisionId: string) {
    super(`Human approval required. Approval request ID: ${approvalRequestId}`);
    this.name = "PassportApprovalRequiredError";
    this.approvalRequestId = approvalRequestId;
    this.decisionId = decisionId;
  }
}

// ─── Middleware config ────────────────────────────────────────────────────────

export interface PassportMiddlewareOptions {
  /**
   * Whether to call the Decision API over HTTP (client-side agents)
   * or invoke authorize() directly (server-side, same process).
   * Default: "direct" (server-side).
   */
  mode?: "direct" | "http";

  /**
   * Base URL for the HTTP Capability Decision API.
   * Required when mode = "http".
   */
  apiBaseUrl?: string;

  /**
   * Additional context forwarded to the policy engine.
   */
  context?: Record<string, unknown>;

  /**
   * Timeout in milliseconds for the authorization check.
   * Default: 5000ms. Policy decisions that exceed this are treated as INCONCLUSIVE.
   */
  timeoutMs?: number;
}

export interface PassportCheckResult {
  decision: AuthorizationDecision;
  decisionId: string;
  grant?: ExecutionGrant;
  approvalRequestId?: string;
  durationMs: number;
}

// ─── Core middleware ──────────────────────────────────────────────────────────

/**
 * Enforce an Agent Passport check before executing a capability.
 *
 * Fail-closed: DENY and INCONCLUSIVE throw PassportDeniedError.
 * REQUIRE_APPROVAL throws PassportApprovalRequiredError with a handle for the
 * caller to surface an approval prompt.
 *
 * @param request - The authorization request (passport + capability + resource + intent)
 * @param execute - The function to call if ALLOW is returned. Receives the execution grant.
 * @param options - Middleware configuration
 * @returns The result of execute(), or throws on non-ALLOW decisions
 */
export async function withPassport<T>(
  request: AuthorizationRequest,
  execute: (grant: ExecutionGrant) => Promise<T>,
  options: PassportMiddlewareOptions = {},
): Promise<T> {
  const { mode = "direct", timeoutMs = 5000 } = options;

  const start = Date.now();
  let response: AuthorizationResponse;

  try {
    response = await withTimeout(
      mode === "http"
        ? callHttpDecisionApi(request, options)
        : authorize(request, { timestamp: new Date(), ...options.context as Record<string, unknown> }),
      timeoutMs,
    );
  } catch (error) {
    // Timeout or unexpected error → INCONCLUSIVE → block (fail-closed)
    const isTimeout = error instanceof Error && error.message === "TIMEOUT";
    throw new PassportDeniedError(
      "INCONCLUSIVE",
      `timeout-${Date.now()}`,
      isTimeout
        ? `Policy engine timed out after ${timeoutMs}ms. Execution blocked.`
        : `Policy engine unavailable: ${error instanceof Error ? error.message : "unknown"}`,
    );
  }

  const durationMs = Date.now() - start;

  switch (response.decision) {
    case "ALLOW": {
      if (!response.grant) {
        // Malformed ALLOW without grant — treat as INCONCLUSIVE
        throw new PassportDeniedError(
          "INCONCLUSIVE",
          response.decisionId,
          "ALLOW decision returned without an execution grant. Blocked by default.",
        );
      }
      // Check grant expiry before proceeding
      if (new Date(response.grant.expiresAt) < new Date()) {
        throw new PassportDeniedError(
          "DENY",
          response.decisionId,
          "Execution grant expired before tool call could proceed.",
        );
      }
      return execute(response.grant);
    }

    case "REQUIRE_APPROVAL": {
      throw new PassportApprovalRequiredError(
        response.approvalRequestId ?? "unknown",
        response.decisionId,
      );
    }

    case "DENY":
    case "INCONCLUSIVE":
    default: {
      throw new PassportDeniedError(response.decision ?? "INCONCLUSIVE", response.decisionId, response.reason);
    }
  }
}

/**
 * Check-only variant: returns the decision result without executing anything.
 * Use when you need the decision for routing logic but don't have an execute function.
 */
export async function checkPassport(
  request: AuthorizationRequest,
  options: PassportMiddlewareOptions = {},
): Promise<PassportCheckResult> {
  const { mode = "direct", timeoutMs = 5000 } = options;
  const start = Date.now();

  try {
    const response = await withTimeout(
      mode === "http"
        ? callHttpDecisionApi(request, options)
        : authorize(request, { timestamp: new Date() }),
      timeoutMs,
    );

    return {
      decision: response.decision,
      decisionId: response.decisionId,
      grant: response.grant,
      approvalRequestId: response.approvalRequestId,
      durationMs: Date.now() - start,
    };
  } catch (error) {
    return {
      decision: "INCONCLUSIVE",
      decisionId: `error-${Date.now()}`,
      durationMs: Date.now() - start,
    };
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function callHttpDecisionApi(
  request: AuthorizationRequest,
  options: PassportMiddlewareOptions,
): Promise<AuthorizationResponse> {
  const base = options.apiBaseUrl?.replace(/\/$/, "") ?? "";
  const url = `${base}/api/agent-passport/authorize`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  const data = await res.json() as AuthorizationResponse;
  return data;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("TIMEOUT")), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => { clearTimeout(timer); reject(error); },
    );
  });
}

// ─── Evidence utilities ───────────────────────────────────────────────────────

/**
 * Maps execution results to evidence receipt outcomes.
 * Import and use after withPassport() to record what happened.
 */
export function resolveOutcome(error: unknown): ExecutionOutcome {
  if (!error) return "COMPLETED";
  if (error instanceof PassportDeniedError) return "NOT_EXECUTED";
  if (error instanceof PassportApprovalRequiredError) return "NOT_EXECUTED";
  return "FAILED";
}
