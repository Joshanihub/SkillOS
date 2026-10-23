import test from "node:test";
import assert from "node:assert/strict";
import type { ModelAdapter, ModelRequest, ModelResponse } from "./adapters";
import { BODY_COMPONENT_KEYS, COMPONENT_LABELS } from "./sds-spec-generated";
import {
  InferenceExecutionUnavailableError,
  InferenceRouter,
  type InferenceRoutingContext,
} from "./inference-router";

function makeValidSdsDocument(): string {
  const body = BODY_COMPONENT_KEYS.map((key) => `## ${COMPONENT_LABELS[key]}\n\nTest content.`).join("\n\n");
  return `---\nskillName: test-skill\nversion: 1.0.0\ndomain: testing\n---\n\n${body}`;
}

function makeAdapter(execute: ModelAdapter["execute"]): ModelAdapter {
  return {
    id: "test-model-adapter",
    provider: "openai",
    defaultModel: "test-model",
    isConfigured: () => true,
    execute,
  };
}

test("inference-router: native mode never echoes input as a completed execution", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Calculate monthly interest via a registered native function",
    isNativeCodeExecution: true,
  };

  assert.equal(InferenceRouter.selectExecutionMode(ctx), "MODE_0_NATIVE");
  await assert.rejects(InferenceRouter.routeAndExecute(ctx, "principal=10000, rate=0.05"), InferenceExecutionUnavailableError);
});

test("inference-router: native executor output is real callback output with no invented confidence", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Calculate monthly interest via a registered native function",
    isNativeCodeExecution: true,
    nativeExecutor: async (input) => `principal=${input.split(",")[0].split("=")[1]}; annualRate=0.05`,
  };
  const result = await InferenceRouter.routeAndExecute(ctx, "principal=10000, rate=0.05");
  assert.equal(result.content, "principal=10000; annualRate=0.05");
  assert.equal(result.tokensUsed, 0);
  assert.equal(result.confidenceScore, null);
  assert.equal(result.evidence.type, "native_callback");
});

test("inference-router: deterministic mode performs canonical structural checks and states their limits", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Verify manifest and check structure of legal-specialist",
    skillBlueprint: makeValidSdsDocument(),
  };
  assert.equal(InferenceRouter.selectExecutionMode(ctx), "DETERMINISTIC");

  const result = await InferenceRouter.routeAndExecute(ctx, "unused input");
  assert.match(result.content, /structure check passed/);
  assert.match(result.content, /does not assess meaning, safety, or runtime behavior/);
  assert.equal(result.tokensUsed, 0);
  assert.equal(result.confidenceScore, null);
  assert.equal(result.evidence.type, "static_structure_check");
});

test("inference-router: confidential data is unavailable when this server cannot attest a local boundary", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Analyze quarterly earnings memo",
    documentSensitivity: "confidential",
    clientCapabilities: { hasWebGPU: true, availableMemoryMb: 4096 },
  };
  assert.equal(InferenceRouter.selectExecutionMode(ctx), "UNAVAILABLE");
  await assert.rejects(InferenceRouter.routeAndExecute(ctx, "Analyze private memo"), InferenceExecutionUnavailableError);
});

test("inference-router: offline local mode uses the supplied model result and fails without fallback", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Summarize this public release note",
    documentSensitivity: "public",
    isOffline: true,
    clientCapabilities: { hasWebGPU: true },
  };
  assert.equal(InferenceRouter.selectExecutionMode(ctx), "LOCAL_WEBGPU");

  const result = await InferenceRouter.routeAndExecute(ctx, "Summarize release note", {
    generateLocalCompletion: async () => ({
      content: "Local model summary",
      modelId: "test-local-model",
      inputTokens: 7,
      outputTokens: 4,
      tokensUsed: 11,
      latencyMs: 8,
    }),
  });
  assert.equal(result.content, "Local model summary");
  assert.equal(result.evidence.type, "local_model_response");
  assert.equal(result.tokensUsed, 11);

  await assert.rejects(InferenceRouter.routeAndExecute(ctx, "Summarize release note", {
    generateLocalCompletion: async () => { throw new Error("WebGPU initialization failed"); },
  }), /WebGPU initialization failed/);
});

test("inference-router: enterprise calls use an exact allowlisted endpoint and actual response", async (t) => {
  const previousAllowedOrigins = process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS;
  process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS = "https://llm-gateway.example.test";
  t.after(() => {
    if (previousAllowedOrigins === undefined) delete process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS;
    else process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS = previousAllowedOrigins;
  });

  const capturedRequest: { url?: URL; body?: Record<string, unknown> } = {};
  const ctx: InferenceRoutingContext = {
    task: "Review an internal contract",
    documentSensitivity: "confidential",
    enterprisePolicy: {
      forbidExternalEgress: true,
      privateEndpointUrl: "https://llm-gateway.example.test/v1",
      privateApiKey: "test-secret",
    },
  };

  const result = await InferenceRouter.routeAndExecute(ctx, "Confidential contract text", {
    fetchEnterpriseEndpoint: async (request, init) => {
      capturedRequest.url = new URL(String(request));
      capturedRequest.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(init?.redirect, "error");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer test-secret");
      return new Response(JSON.stringify({
        model: "private-model-v1",
        choices: [{ message: { content: "The configured endpoint returned this review." } }],
        usage: { total_tokens: 37 },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });

  assert.equal(capturedRequest.url?.href, "https://llm-gateway.example.test/v1/chat/completions");
  assert.equal(capturedRequest.body?.messages instanceof Array, true);
  assert.equal(result.content, "The configured endpoint returned this review.");
  assert.equal(result.tokensUsed, 37);
  assert.equal(result.evidence.type, "configured_endpoint_response");
  assert.equal(result.confidenceScore, null);
});

test("inference-router: rejects an endpoint outside the configured allowlist before sending data", async (t) => {
  const previousAllowedOrigins = process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS;
  process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS = "https://approved.example.test";
  t.after(() => {
    if (previousAllowedOrigins === undefined) delete process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS;
    else process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS = previousAllowedOrigins;
  });

  let requestSent = false;
  const ctx: InferenceRoutingContext = {
    task: "Run internal analysis",
    enterprisePolicy: {
      forbidExternalEgress: true,
      privateEndpointUrl: "https://attacker.example.test/v1",
    },
  };

  await assert.rejects(InferenceRouter.routeAndExecute(ctx, "private content", {
    fetchEnterpriseEndpoint: async () => {
      requestSent = true;
      return new Response();
    },
  }), InferenceExecutionUnavailableError);
  assert.equal(requestSent, false);
});

test("inference-router: hosted mode returns provider output and does not invent confidence", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Explain a public governance concept",
    documentSensitivity: "public",
  };
  const result = await InferenceRouter.routeAndExecute(ctx, "Explain a quorum", {
    getHostedAdapter: () => makeAdapter(async (_request: ModelRequest): Promise<ModelResponse> => ({
      content: "Quorum means enough authorized participants agree.",
      tokensUsed: { input: 10, output: 8, total: 18 },
      model: "test-model",
      latencyMs: 4,
    })),
  });

  assert.equal(result.mode, "HOSTED");
  assert.equal(result.tokensUsed, 18);
  assert.equal(result.confidenceScore, null);
  assert.equal(result.evidence.engine, "openai:test-model");
});

test("inference-router: hosted provider failures propagate instead of becoming fake deterministic success", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Explain a public governance concept",
    documentSensitivity: "public",
  };

  await assert.rejects(InferenceRouter.routeAndExecute(ctx, "Explain a quorum", {
    getHostedAdapter: () => makeAdapter(async () => { throw new Error("provider unavailable"); }),
  }), /provider unavailable/);
});
