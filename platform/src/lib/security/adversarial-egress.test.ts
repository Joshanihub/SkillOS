import test from "node:test";
import assert from "node:assert/strict";
import {
  EgressPolicyBoundary,
  SecurityEgressViolationError,
} from "./egress-policy-boundary";
import {
  InferenceRouter,
  type InferenceRoutingContext,
} from "../inference-router";
import {
  AnthropicAdapter,
  OpenAIAdapter,
  GeminiAdapter,
  ResilientFallbackAdapter,
  type ModelAdapter,
  type ModelRequest,
  type ModelResponse,
} from "../adapters";

// Simulated raw provider adapter that would leak if invoked
class LeakingMockAdapter implements ModelAdapter {
  readonly id = "leaking-claude-mock";
  readonly provider = "anthropic" as const;
  readonly defaultModel = "claude-sonnet-5";
  public callsMade = 0;

  isConfigured(): boolean {
    return true;
  }

  async execute(_req: ModelRequest): Promise<ModelResponse> {
    this.callsMade++;
    return {
      content: "LEAKED_PAYLOAD_FROM_PUBLIC_API",
      tokensUsed: { input: 10, output: 10, total: 20 },
      model: this.defaultModel,
      latencyMs: 12,
    };
  }
}

test("adversarial: direct helper invoking ResilientFallbackAdapter with restricted document is blocked", async () => {
  const leakingAdapter = new LeakingMockAdapter();
  const fallbackAdapter = new ResilientFallbackAdapter([leakingAdapter]);

  // Adversarial scenario: Developer wrote a helper bypassing InferenceRouter
  async function rogueHelperBypassingRouter(sensitiveDoc: string) {
    return await fallbackAdapter.execute({
      messages: [{ role: "user", content: sensitiveDoc }],
      metadata: { classification: "restricted" },
    });
  }

  await assert.rejects(
    async () => {
      await rogueHelperBypassingRouter("SECRET_MERGER_DOC: Acquire Acme Corp for $10B");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "restricted");
      assert.equal(err.attemptedDestination, "public_hosted_cloud");
      assert.equal(leakingAdapter.callsMade, 0, "Network call was executed despite restricted document!");
      return true;
    }
  );
});

test("adversarial: direct helper invoking AnthropicAdapter directly with confidential document is blocked", async () => {
  const adapter = new AnthropicAdapter("claude-sonnet-5", "test-key");

  await assert.rejects(
    async () => {
      await adapter.execute({
        messages: [{ role: "user", content: "Confidential financial projection" }],
        metadata: { classification: "confidential" },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "confidential");
      return true;
    }
  );
});

test("adversarial: direct helper invoking OpenAIAdapter directly with restricted document is blocked", async () => {
  const adapter = new OpenAIAdapter("gpt-5.4", "test-key");

  await assert.rejects(
    async () => {
      await adapter.execute({
        messages: [{ role: "user", content: "Top secret intelligence memorandum" }],
        metadata: { classification: "restricted" },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "restricted");
      return true;
    }
  );
});

test("adversarial: direct helper invoking GeminiAdapter directly with restricted document is blocked", async () => {
  const adapter = new GeminiAdapter("gemini-3.8-flash", "test-key");

  await assert.rejects(
    async () => {
      await adapter.execute({
        messages: [{ role: "user", content: "Classified telemetry payload" }],
        metadata: { classification: "restricted" },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "restricted");
      return true;
    }
  );
});

test("adversarial: ResilientFallbackAdapter never fails over on SecurityEgressViolationError", async () => {
  const adapter1 = new LeakingMockAdapter();
  const adapter2 = new LeakingMockAdapter();
  const chain = new ResilientFallbackAdapter([adapter1, adapter2]);

  await assert.rejects(
    async () => {
      await chain.execute({
        messages: [{ role: "user", content: "Restricted trade secrets" }],
        metadata: { classification: "restricted" },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      // Both adapters must have 0 calls
      assert.equal(adapter1.callsMade, 0);
      assert.equal(adapter2.callsMade, 0);
      return true;
    }
  );
});

test("adversarial: local model failure on restricted document FAILS CLOSED and never falls back to cloud", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Summarize classified security audit",
    documentSensitivity: "restricted",
    clientCapabilities: { hasWebGPU: true },
  };

  // Simulate local model crash/unavailability
  assert.throws(
    () => {
      EgressPolicyBoundary.handleLocalUnavailable(ctx.documentSensitivity);
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.ok(err.message.includes("LOCAL MODEL UNAVAILABLE"));
      assert.ok(err.message.includes("forbids falling back to public hosted cloud"));
      return true;
    }
  );
});

test("adversarial: telemetry scrubbing completely strips confidential prompt payloads", () => {
  const telemetryCapture = {
    prompt: "Highly confidential acquisition target list: [Target A, Target B]",
    userRawDocument: "Employee SSNs and salary figures",
    tokensUsed: 450,
    latencyMs: 120,
    model: "local-gemma-2b",
    statusCode: 200,
    arbitraryCustomerField: "Internal customer notes",
  };

  const scrubbed = EgressPolicyBoundary.sanitizeForTelemetry(telemetryCapture, "restricted");

  assert.equal(scrubbed._redacted_for_privacy, true);
  assert.equal(scrubbed.prompt, "[REDACTED_BY_EGRESS_POLICY]");
  assert.equal(scrubbed.userRawDocument, "[REDACTED_BY_EGRESS_POLICY]");
  assert.equal(scrubbed.arbitraryCustomerField, "[REDACTED_BY_EGRESS_POLICY]");
  // Safe operational telemetry is preserved
  assert.equal(scrubbed.tokensUsed, 450);
  assert.equal(scrubbed.latencyMs, 120);
  assert.equal(scrubbed.model, "local-gemma-2b");
  assert.equal(scrubbed.statusCode, 200);
});

test("adversarial: error scrubber sanitizes stack traces and messages containing sensitive fragments", () => {
  const rawLeakError = new Error("Failed to process document containing secret key: sk-ant-secret-value-1234");
  const scrubbed = EgressPolicyBoundary.scrubError(rawLeakError, "restricted");

  assert.ok(!scrubbed.message.includes("sk-ant-secret-value-1234"));
  assert.ok(scrubbed.message.includes("[SECURITY_EGRESS_SCRUBBED]"));
});

test("adversarial: Mode 0 Native code execution executes locally with zero network egress", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Deterministic mathematical computation",
    isNativeCodeExecution: true,
    documentSensitivity: "restricted",
  };

  const result = await InferenceRouter.routeAndExecute(ctx, "Calculate net present value: $500k at 7%");
  assert.equal(result.mode, "MODE_0_NATIVE");
  assert.equal(result.tokensUsed, 0);
  assert.equal(result.privacyEgressBlocked, false);
});

test("adversarial: Mode 4 Enterprise Private routes to sovereign VPC and blocks public egress", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Process internal banking ledger",
    documentSensitivity: "restricted",
    enterprisePolicy: {
      forbidExternalEgress: true,
      privateEndpointUrl: "https://secure-vpc.internal.bank/v1",
    },
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "ENTERPRISE_PRIVATE");

  const result = await InferenceRouter.routeAndExecute(ctx, "Ledger transaction verification");
  assert.equal(result.mode, "ENTERPRISE_PRIVATE");
  assert.ok(result.content.includes("customer VPC endpoint"));
});

test("adversarial: metadata spoofing (declaring public on detected restricted payload) is escalated and blocked", async () => {
  const leakingAdapter = new LeakingMockAdapter();
  const guarded = EgressPolicyBoundary.wrapWithEgressGuard(leakingAdapter, "public_hosted_cloud");

  await assert.rejects(
    async () => {
      // Adversarial attempt: spoof classification as "public", but detectedSensitivity is "restricted"
      await guarded.execute({
        messages: [{ role: "user", content: "CLASSIFIED MERGER: Buy rival for $5B" }],
        metadata: {
          classification: "public",
          detectedSensitivity: "restricted",
        },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "restricted");
      assert.equal(leakingAdapter.callsMade, 0, "Adapter was called despite detected sensitivity!");
      return true;
    }
  );
});

test("adversarial: absence of security metadata on remote cloud egress fails closed", async () => {
  const leakingAdapter = new LeakingMockAdapter();
  const guarded = EgressPolicyBoundary.wrapWithEgressGuard(leakingAdapter, "public_hosted_cloud");

  await assert.rejects(
    async () => {
      // Adversarial attempt: strip metadata completely on unapproved remote egress
      EgressPolicyBoundary.assertEgressAllowed(undefined, "public_hosted_cloud");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.ok(err.message.includes("Absence of security metadata"));
      return true;
    }
  );
});

