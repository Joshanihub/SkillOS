import assert from "node:assert/strict";
import test from "node:test";
import {
  createWorkflowApprovalDefinition,
  createWorkflowRunRevisionMetadata,
  formatWorkflowApprovalActor,
  getWorkflowExecutionFingerprint,
  isWorkflowApprovalCurrent,
  readWorkflowRunRevisionFingerprint,
  revokeWorkflowApproval,
} from "./workflow-approval";

const executionIdentity = { userId: "owner-a", orgId: null, requiresApproval: true, triggerType: "manual" };
const originalDefinition = JSON.stringify({ skills: ["software_architect"], outcome: "Review safely", delivery: "none" });

test("approval remains valid when only JSON property order differs", () => {
  const approvedDefinition = createWorkflowApprovalDefinition(originalDefinition, executionIdentity, {
    approvedAt: "2026-10-22T00:00:00.000Z",
    approvedBy: "mcp:session:user-1",
    reason: "Reviewed this exact workflow definition.",
  });

  assert.ok(approvedDefinition);
  assert.equal(isWorkflowApprovalCurrent(approvedDefinition, executionIdentity), true);
  assert.equal(isWorkflowApprovalCurrent(JSON.stringify({ delivery: "none", outcome: "Review safely", skills: ["software_architect"], approvalGate: JSON.parse(approvedDefinition).approvalGate }), executionIdentity), true);
});

test("a changed skill, outcome, approval requirement, trigger, owner, or organization invalidates approval", () => {
  const approvedDefinition = createWorkflowApprovalDefinition(originalDefinition, executionIdentity, {
    approvedAt: "2026-10-22T00:00:00.000Z",
    approvedBy: "mcp:api_key:user-1",
    reason: null,
  });

  assert.ok(approvedDefinition);
  assert.equal(isWorkflowApprovalCurrent(JSON.stringify({ ...JSON.parse(approvedDefinition), skills: ["security_auditor"] }), executionIdentity), false);
  assert.equal(isWorkflowApprovalCurrent(approvedDefinition, { ...executionIdentity, requiresApproval: false }), false);
  assert.equal(isWorkflowApprovalCurrent(approvedDefinition, { ...executionIdentity, triggerType: "pull_request" }), false);
  assert.equal(isWorkflowApprovalCurrent(approvedDefinition, { ...executionIdentity, userId: "owner-b" }), false);
  assert.equal(isWorkflowApprovalCurrent(approvedDefinition, { ...executionIdentity, orgId: "org-b" }), false);
});

test("old boolean-only approvals fail closed and approval can be revoked", () => {
  const legacyApproval = JSON.stringify({ skills: ["software_architect"], approvalGate: { approved: true } });
  assert.equal(isWorkflowApprovalCurrent(legacyApproval, executionIdentity), false);
  assert.equal(isWorkflowApprovalCurrent(revokeWorkflowApproval(legacyApproval), executionIdentity), false);
  assert.equal(createWorkflowApprovalDefinition("not-json", executionIdentity, {
    approvedAt: "2026-10-22T00:00:00.000Z",
    approvedBy: "mcp:session:user-1",
    reason: null,
  }), null);
});

test("run revision metadata records the same exact executable fingerprint", () => {
  const metadata = createWorkflowRunRevisionMetadata(originalDefinition, executionIdentity);
  assert.equal(readWorkflowRunRevisionFingerprint(metadata), getWorkflowExecutionFingerprint(originalDefinition, executionIdentity));
  assert.equal(readWorkflowRunRevisionFingerprint("{}"), null);
  assert.equal(formatWorkflowApprovalActor("session", "user-1"), "mcp:session:user-1");
});
