import test from "node:test";
import assert from "node:assert/strict";
import {
  AGENT_EXECUTION_DATA_CLASSIFICATION,
  AGENT_EXECUTION_MAX_INPUT_CHARACTERS,
  AGENT_EXECUTION_MAX_MODEL_TOKENS,
  AgentExecutionPolicyError,
  canAccessAgentSeat,
  validateAgentExecutionConfiguration,
  validateAgentExecutionRequest,
} from "./agent-execution-policy";
import { EgressPolicyBoundary } from "./security/egress-policy-boundary";

test("agent execution consent is required before serialization or queueing", () => {
  assert.throws(
    () => validateAgentExecutionRequest({ task: "review this" }, false),
    (error: unknown) => error instanceof AgentExecutionPolicyError && error.code === "EXTERNAL_PROCESSING_CONSENT_REQUIRED",
  );
});

test("organization seat access requires current membership even for its creator", () => {
  const seat = { userId: "creator", orgId: "org-a" };
  assert.equal(canAccessAgentSeat(seat, "creator", null), false);
  assert.equal(canAccessAgentSeat(seat, "member", { role: "member", joinedAt: new Date() }), true);
  assert.equal(canAccessAgentSeat(seat, "former-member", { role: "admin", joinedAt: null }), false);
});

test("only organization administrators may change a shared seat, while personal owners retain control", () => {
  const sharedSeat = { userId: "creator", orgId: "org-a" };
  const personalSeat = { userId: "owner", orgId: null };
  assert.equal(canAccessAgentSeat(sharedSeat, "member", { role: "member", joinedAt: new Date() }, true), false);
  assert.equal(canAccessAgentSeat(sharedSeat, "admin", { role: "admin", joinedAt: new Date() }, true), true);
  assert.equal(canAccessAgentSeat(personalSeat, "owner", null, true), true);
});

test("agent execution accepts bounded JSON and returns its fixed classification", () => {
  const result = validateAgentExecutionRequest({ task: "review this" }, true);
  assert.equal(result.serializedInput, '{"task":"review this"}');
  assert.equal(result.dataClassification, AGENT_EXECUTION_DATA_CLASSIFICATION);
});

test("agent execution rejects non-object and oversized inputs at the boundary", () => {
  assert.throws(
    () => validateAgentExecutionRequest(["not", "an", "object"], true),
    (error: unknown) => error instanceof AgentExecutionPolicyError && error.code === "INVALID_INPUT",
  );
  assert.throws(
    () => validateAgentExecutionRequest({ task: "x".repeat(AGENT_EXECUTION_MAX_INPUT_CHARACTERS) }, true),
    (error: unknown) => error instanceof AgentExecutionPolicyError && error.code === "INPUT_TOO_LARGE",
  );
});

test("agent model configuration keeps valid boundary values and rejects invalid fields", () => {
  assert.deepEqual(validateAgentExecutionConfiguration({ temperature: 0, maxTokens: AGENT_EXECUTION_MAX_MODEL_TOKENS }), {
    temperature: 0,
    maxTokens: AGENT_EXECUTION_MAX_MODEL_TOKENS,
  });
  assert.throws(() => validateAgentExecutionConfiguration({ temperature: 1.01 }), /Temperature must be/);
  assert.throws(() => validateAgentExecutionConfiguration({ maxTokens: AGENT_EXECUTION_MAX_MODEL_TOKENS + 1 }), /maxTokens must be/);
  assert.throws(() => validateAgentExecutionConfiguration({ systemPrompt: "override" }), /unsupported fields/);
});

test("internal agent data may cross the hosted boundary only after the consent policy supplies classification", () => {
  const request = validateAgentExecutionRequest({ task: "review this" }, true);
  assert.doesNotThrow(() => EgressPolicyBoundary.assertEgressAllowed(request.dataClassification, "public_hosted_cloud"));
  assert.throws(() => EgressPolicyBoundary.assertEgressAllowed("restricted", "public_hosted_cloud"), /Restricted documents/);
});
