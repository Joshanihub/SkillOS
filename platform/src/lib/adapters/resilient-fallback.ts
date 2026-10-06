import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";
import {
  EgressPolicyBoundary,
  type DataClassification,
} from "../security/egress-policy-boundary";

function isTransientError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  // Security violations must NEVER be treated as transient errors
  if (err.name === "SecurityEgressViolationError") return false;

  const msg = err.message.toLowerCase();
  // HTTP status codes indicating capacity or transient overload
  if (/\b(503|429|502|504)\b/.test(msg)) return true;
  // Network connection failures
  if (/econnreset|econnrefused|etimedout|socket hang up|network error|fetch failed/.test(msg)) return true;
  // Provider-specific capacity / quota / overload messages
  if (/overloaded|capacity|no capacity|temporarily unavailable|rate_limit|rate limit|quota exceeded|resource has been exhausted/.test(msg)) {
    return true;
  }
  return false;
}

export class ResilientFallbackAdapter implements ModelAdapter {
  readonly id = "resilient-fallback";
  readonly provider = "anthropic" as const; // Inherits primary provider role
  readonly defaultModel: string;
  private readonly adapters: ModelAdapter[];

  constructor(adapters: ModelAdapter[]) {
    if (adapters.length === 0) {
      throw new Error("ResilientFallbackAdapter requires at least one configured adapter.");
    }
    this.adapters = adapters;
    this.defaultModel = adapters[0].defaultModel;
  }

  isConfigured(): boolean {
    return this.adapters.some((a) => a.isConfigured());
  }

  get configuredAdapters(): ModelAdapter[] {
    return this.adapters.filter((a) => a.isConfigured());
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    // 1. Authoritative egress check before ANY candidate adapter execution: fail closed if unclassified
    const classification = request.metadata?.classification as DataClassification | undefined;
    EgressPolicyBoundary.assertEgressAllowed(classification, "public_hosted_cloud");

    const candidates = this.configuredAdapters;
    if (candidates.length === 0) {
      throw new Error("No configured model adapters available for execution.");
    }

    let lastError: unknown;

    for (let i = 0; i < candidates.length; i++) {
      const adapter = candidates[i];
      try {
        return await adapter.execute(request);
      } catch (err) {
        lastError = err;

        // Security violations must NEVER fail over to subsequent providers
        if (err instanceof Error && err.name === "SecurityEgressViolationError") {
          throw err;
        }

        const transient = isTransientError(err);
        const hasNext = i < candidates.length - 1;

        if (transient && hasNext) {
          const nextAdapter = candidates[i + 1];
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error(
            `[SkillOS Labs Inc Model Resilience] Provider '${adapter.provider}' encountered transient capacity error: "${errMsg}". ` +
            `Failing over upstream to '${nextAdapter.provider}' (model=${nextAdapter.defaultModel})...\n`
          );
          continue;
        }

        // Non-transient error (e.g. invalid prompt/schema) or last available provider
        throw err;
      }
    }

    throw lastError;
  }
}

