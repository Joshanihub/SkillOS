import test from "node:test";
import assert from "node:assert/strict";
import { DelegationEscalationGuard } from "./delegation-escalation-guard";
import type { PassportClaims } from "./types";

function createMockParentClaims(): PassportClaims {
  const now = Math.floor(Date.now() / 1000);
  return {
    jti: "jti_parent_test",
    iss: "skillos-platform",
    sub: "user_owner_1",
    aud: "skillos-platform",
    iat: now,
    exp: now + 3600, // 1 hour
    agent: {
      id: "agent_orchestrator",
      name: "Orchestrator Agent",
      version: "1.0.0",
      platform: "skillos",
      clientId: "mcp-client-1",
    },
    purpose: "Primary workflow execution",
    capabilities: ["repository.read", "analysis.execute", "test.execute"],
    resources: ["repository:org/repo-a", "repository:org/repo-b/*"],
    constraints: {
      expiresAt: new Date((now + 3600) * 1000).toISOString(),
      maxSpend: { currency: "USD", amount: "10.00" },
      maxActions: 50,
      allowedIpRanges: ["10.0.0.0/8"],
      allowedTimeWindows: [],
    },
    policyVersion: "default",
    delegationChain: [],
  };
}

test("delegation guard: approves monotonic sub-delegation within bounds", () => {
  const parent = createMockParentClaims();
  const now = Math.floor(Date.now() / 1000);

  const validChildRequest = {
    capabilities: ["repository.read", "analysis.execute"], // subset
    resources: ["repository:org/repo-a", "repository:org/repo-b/src"], // subset & prefix
    expiresAt: now + 1800, // 30 mins <= 1 hour
    constraints: {
      maxSpend: { currency: "USD", amount: "5.00" }, // $5 <= $10
      maxActions: 25, // 25 <= 50
    },
  };

  const result = DelegationEscalationGuard.validateDelegation(parent, validChildRequest);
  assert.equal(result.valid, true);
  assert.equal(result.violations.length, 0);
});

test("delegation guard: rejects capability escalation attempts", () => {
  const parent = createMockParentClaims();
  const now = Math.floor(Date.now() / 1000);

  const escalatingRequest = {
    capabilities: ["repository.read", "repository.write"], // "repository.write" not in parent!
    resources: ["repository:org/repo-a"],
    expiresAt: now + 1800,
    constraints: {
      maxSpend: { currency: "USD", amount: "5.00" },
      maxActions: 20,
    },
  };

  const result = DelegationEscalationGuard.validateDelegation(parent, escalatingRequest);
  assert.equal(result.valid, false);
  const capViolation = result.violations.find((v) => v.code === "CAPABILITY_ESCALATION");
  assert.ok(capViolation);
  assert.equal(capViolation.target, "repository.write");
});

test("delegation guard: rejects resource scope widening attempts", () => {
  const parent = createMockParentClaims();
  const now = Math.floor(Date.now() / 1000);

  const outOfScopeRequest = {
    capabilities: ["repository.read"],
    resources: ["repository:org/unauthorized-repo"], // not in parent!
    expiresAt: now + 1800,
    constraints: {
      maxSpend: { currency: "USD", amount: "5.00" },
      maxActions: 10,
    },
  };

  const result = DelegationEscalationGuard.validateDelegation(parent, outOfScopeRequest);
  assert.equal(result.valid, false);
  const resViolation = result.violations.find((v) => v.code === "RESOURCE_ESCALATION");
  assert.ok(resViolation);
  assert.equal(resViolation.target, "repository:org/unauthorized-repo");
});

test("delegation guard: rejects expiry, spend, and action limit escalations", () => {
  const parent = createMockParentClaims();
  const now = Math.floor(Date.now() / 1000);

  const overLimitRequest = {
    capabilities: ["repository.read"],
    resources: ["repository:org/repo-a"],
    expiresAt: now + 7200, // 2 hours > 1 hour!
    constraints: {
      maxSpend: { currency: "USD", amount: "20.00" }, // $20 > $10!
      maxActions: 100, // 100 > 50!
    },
  };

  const result = DelegationEscalationGuard.validateDelegation(parent, overLimitRequest);
  assert.equal(result.valid, false);
  assert.equal(result.violations.length, 3);

  const codes = result.violations.map((v) => v.code);
  assert.ok(codes.includes("EXPIRY_ESCALATION"));
  assert.ok(codes.includes("SPEND_LIMIT_ESCALATION"));
  assert.ok(codes.includes("ACTION_LIMIT_ESCALATION"));
});
