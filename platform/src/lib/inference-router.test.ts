import test from "node:test";
import assert from "node:assert/strict";
import {
  InferenceRouter,
  type InferenceRoutingContext,
} from "./inference-router";
import { SecurityEgressViolationError } from "./security/egress-policy-boundary";

test("inference-router: selects MODE_0_NATIVE when task is native code execution", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Calculate monthly interest via math function",
    isNativeCodeExecution: true,
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "MODE_0_NATIVE");

  const result = await InferenceRouter.routeAndExecute(ctx, "Compute interest on $10,000 at 5%");
  assert.equal(result.mode, "MODE_0_NATIVE");
  assert.equal(result.tokensUsed, 0);
  assert.ok(result.content.includes("Mode 0: Native Execution"));
});

test("inference-router: selects DETERMINISTIC mode for structural schema validation tasks", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Verify manifest and check structure of legal-specialist",
    skillBlueprint: "# Domain Specialist Blueprint\n## CRITICAL OPERATIONAL RULES\n- Never hallucinate",
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "DETERMINISTIC");

  const result = await InferenceRouter.routeAndExecute(ctx, "Check schema validity");
  assert.equal(result.mode, "DETERMINISTIC");
  assert.equal(result.tokensUsed, 0);
  assert.equal(result.attestation.deterministicProof, true);
  assert.ok(result.content.includes("Deterministic Verification"));
});

test("inference-router: selects LOCAL_WEBGPU mode when document is confidential and device supports WebGPU", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Analyze quarterly earnings memo",
    documentSensitivity: "confidential",
    clientCapabilities: { hasWebGPU: true, availableMemoryMb: 4096 },
    skillBlueprint: "# Domain Specialist Blueprint\n## CRITICAL OPERATIONAL RULES\n- High security",
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "LOCAL_WEBGPU");

  const result = await InferenceRouter.routeAndExecute(ctx, "Analyze private memo");
  assert.equal(result.mode, "LOCAL_WEBGPU");
  assert.ok(result.content.includes("Local WebGPU Inference"));
  assert.equal(result.privacyEgressBlocked, false);
});

test("inference-router: falls back to DETERMINISTIC mode when confidential document is processed on non-WebGPU hardware", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Analyze confidential contract",
    documentSensitivity: "confidential",
    clientCapabilities: { hasWebGPU: false },
    skillBlueprint: "# Domain Specialist Blueprint\n## CRITICAL OPERATIONAL RULES\n- Zero leak",
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "DETERMINISTIC");

  const result = await InferenceRouter.routeAndExecute(ctx, "Contract text");
  assert.equal(result.mode, "DETERMINISTIC");
  assert.equal(result.attestation.deterministicProof, true);
});

test("inference-router: selects ENTERPRISE_PRIVATE mode when enterprise policy forbids external egress", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Internal compliance check",
    enterprisePolicy: {
      forbidExternalEgress: true,
      privateEndpointUrl: "https://llm-gateway.enterprise-vpc.internal/v1",
    },
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "ENTERPRISE_PRIVATE");

  const result = await InferenceRouter.routeAndExecute(ctx, "Review internal audit");
  assert.equal(result.mode, "ENTERPRISE_PRIVATE");
  assert.ok(result.content.includes("customer VPC endpoint"));
  assert.ok(result.attestation.engine.includes("Enterprise-VPC"));
});

test("inference-router: selects HOSTED mode for general tasks with zero privacy restrictions", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Explain how SkillOS helps ChatGPT users",
    documentSensitivity: "public",
  };

  const mode = InferenceRouter.selectExecutionMode(ctx);
  assert.equal(mode, "HOSTED");
});

test("inference-router: enforces SecurityEgressViolationError when restricted document attempts hosted egress", async () => {
  const ctx: InferenceRoutingContext = {
    task: "Explain top-secret M&A strategy",
    documentSensitivity: "restricted",
  };

  // If someone forced HOSTED mode on restricted data, the EgressPolicyBoundary throws
  await assert.rejects(
    async () => {
      // Simulate bypassing router select and forcing routeAndExecute with restricted hosted context
      const { EgressPolicyBoundary } = await import("./security/egress-policy-boundary");
      EgressPolicyBoundary.assertEgressAllowed(ctx.documentSensitivity, "public_hosted_cloud");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "restricted");
      assert.equal(err.attemptedDestination, "public_hosted_cloud");
      return true;
    }
  );
});
