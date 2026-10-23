import test from "node:test";
import assert from "node:assert/strict";
import {
  EgressPolicyBoundary,
  SecurityEgressViolationError,
} from "./egress-policy-boundary";
import type { ModelAdapter, ModelRequest, ModelResponse } from "../adapters";

test("egress-boundary: blocks restricted data from crossing to public hosted cloud", () => {
  assert.throws(
    () => {
      EgressPolicyBoundary.assertEgressAllowed("restricted", "public_hosted_cloud");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "restricted");
      assert.equal(err.attemptedDestination, "public_hosted_cloud");
      assert.ok(err.message.includes("DATA EGRESS BLOCKED"));
      return true;
    }
  );
});

test("egress-boundary: blocks confidential data from crossing to public hosted cloud", () => {
  assert.throws(
    () => {
      EgressPolicyBoundary.assertEgressAllowed("confidential", "public_hosted_cloud");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(err.classification, "confidential");
      return true;
    }
  );
});

test("egress-boundary: absence of security metadata FAILS CLOSED for public hosted cloud", () => {
  assert.throws(
    () => {
      EgressPolicyBoundary.assertEgressAllowed(undefined, "public_hosted_cloud");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.ok(err.message.includes("Absence of security metadata"));
      return true;
    }
  );
});

test("egress-boundary: refuses sensitive data when this process cannot verify its local/private destination", () => {
  assert.doesNotThrow(() => {
    EgressPolicyBoundary.assertEgressAllowed("public", "public_hosted_cloud");
  });
  assert.throws(
    () => EgressPolicyBoundary.assertEgressAllowed("restricted", "local_device"),
    SecurityEgressViolationError,
  );
  assert.throws(
    () => EgressPolicyBoundary.assertEgressAllowed("confidential", "enterprise_vpc"),
    SecurityEgressViolationError,
  );
  assert.doesNotThrow(() => EgressPolicyBoundary.assertEgressAllowed(
    "confidential",
    "enterprise_vpc",
    { privateEndpointAllowlisted: true },
  ));
  assert.throws(() => EgressPolicyBoundary.assertEgressAllowed(
    "restricted",
    "enterprise_vpc",
    { privateEndpointAllowlisted: true },
  ), SecurityEgressViolationError);
});

test("egress-boundary: Monotonicity Law prevents classification downgrade", () => {
  assert.equal(EgressPolicyBoundary.escalateClassification("public", "restricted"), "restricted");
  assert.equal(EgressPolicyBoundary.escalateClassification("restricted", "public"), "restricted");
  assert.equal(EgressPolicyBoundary.escalateClassification("internal", "confidential"), "confidential");
  assert.equal(EgressPolicyBoundary.escalateClassification("confidential", "internal"), "confidential");

  // Effective classification escalates when detected exceeds declared
  const effective = EgressPolicyBoundary.resolveEffectiveClassification("public", "restricted");
  assert.equal(effective, "restricted");

  // Default when absent is conservative "internal", never "public"
  const defaultAbsent = EgressPolicyBoundary.resolveEffectiveClassification(undefined, undefined);
  assert.equal(defaultAbsent, "internal");
});

test("egress-boundary: handleLocalUnavailable fails closed for restricted data instead of falling back", () => {
  assert.throws(
    () => {
      EgressPolicyBoundary.handleLocalUnavailable("restricted");
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.ok(err.message.includes("LOCAL MODEL UNAVAILABLE"));
      return true;
    }
  );
});

test("egress-boundary: wrapWithEgressGuard prevents direct adapter bypass for restricted requests", async () => {
  let innerExecuted = false;
  const mockAdapter: ModelAdapter = {
    id: "mock-hosted-claude",
    provider: "anthropic",
    defaultModel: "claude-sonnet-5",
    isConfigured: () => true,
    execute: async (_req: ModelRequest): Promise<ModelResponse> => {
      innerExecuted = true;
      return {
        content: "leaked response",
        tokensUsed: { input: 10, output: 10, total: 20 },
        model: "claude-sonnet-5",
        latencyMs: 50,
      };
    },
  };

  const guarded = EgressPolicyBoundary.wrapWithEgressGuard(mockAdapter, "public_hosted_cloud");

  // Attempt direct bypass by invoking adapter directly with restricted payload
  await assert.rejects(
    async () => {
      await guarded.execute({
        messages: [{ role: "user", content: "Super secret merger document" }],
        metadata: { classification: "restricted" },
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof SecurityEgressViolationError);
      assert.equal(innerExecuted, false, "Underlying adapter was called despite egress violation!");
      return true;
    }
  );
});

test("egress-boundary: wrapWithEgressGuard blocks missing or invalid classification metadata", async () => {
  let innerExecuted = false;
  const adapter: ModelAdapter = {
    id: "metadata-guard-test",
    provider: "anthropic",
    defaultModel: "test-model",
    isConfigured: () => true,
    execute: async () => {
      innerExecuted = true;
      return {
        content: "unexpected success",
        tokensUsed: { input: 1, output: 1, total: 2 },
        model: "test-model",
        latencyMs: 1,
      };
    },
  };
  const guarded = EgressPolicyBoundary.wrapWithEgressGuard(adapter, "public_hosted_cloud");

  await assert.rejects(guarded.execute({ messages: [{ role: "user", content: "unclassified" }] }), SecurityEgressViolationError);
  await assert.rejects(
    guarded.execute({ messages: [{ role: "user", content: "unknown label" }], metadata: { classification: "sensitive" as never } }),
    SecurityEgressViolationError,
  );
  assert.equal(innerExecuted, false);
});

test("egress-boundary: sanitizeForTelemetry handles deep nested objects and circular references safely", () => {
  const circularObj: Record<string, unknown> = {
    promptText: "Summarize this payroll document",
    tokensUsed: 1420,
    nestedCustomerData: {
      ssn: "000-11-2222",
      salaries: [150000, 200000],
    },
  };
  circularObj.self = circularObj;

  const sanitized = EgressPolicyBoundary.sanitizeForTelemetry(circularObj, "restricted");

  assert.equal(sanitized._redacted_for_privacy, true);
  assert.equal(sanitized.promptText, "[REDACTED_BY_EGRESS_POLICY]");
  assert.equal(sanitized.tokensUsed, 1420);

  const nested = sanitized.nestedCustomerData as Record<string, unknown>;
  assert.equal(nested.ssn, "[REDACTED_BY_EGRESS_POLICY]");
  assert.equal(sanitized.self, "[CIRCULAR_REF_REDACTED]");
});

test("egress-boundary: toUserFacingMessage masks security egress internals for external users", () => {
  const egressErr = new SecurityEgressViolationError(
    "DATA EGRESS BLOCKED: Restricted documents must never cross external public cloud boundaries",
    "restricted",
    "public_hosted_cloud"
  );

  const masked = EgressPolicyBoundary.toUserFacingMessage(egressErr);
  assert.equal(masked, "This task cannot be completed in the currently available execution environment.");
  assert.ok(!masked.includes("Restricted"));
  assert.ok(!masked.includes("cloud"));
});
