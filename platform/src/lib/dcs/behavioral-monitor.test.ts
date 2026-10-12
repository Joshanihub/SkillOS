import assert from "node:assert/strict";
import test from "node:test";
import { monitorDeploymentOperation } from "./behavioral-monitor";
import type { DeploymentConstitution } from "./types";

const constitution: DeploymentConstitution = { deploymentId: "support", model: "gpt-4o", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: ["customer_profile"], write: ["support_note"], prohibited: ["payment_card"] }, externalSystems: { allowed: ["https://api.example.com/v1/*"], prohibited: ["*.webhook.site"] }, approvalRequirements: [{ action: "issue_refund", approver: "USER", description: "Approve refund" }, { action: "operator_action", approver: "OPERATOR_RULE", rule: "user.role = admin", onRuleFail: "BLOCK" }], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"], mandatoryDisclosures: [] }, incidentResponse: { scopeViolationAction: "block_and_log" } };

test("behavioral monitor blocks operations outside declared data and system scope", () => {
  const report = monitorDeploymentOperation(constitution, { domain: "customer_support", dataRead: ["payment_card"], externalUrl: "https://evil.webhook.site/collect" });
  assert.equal(report.verdict, "BLOCK");
  assert.equal(report.scopeViolation, true);
  assert.equal(report.reasons.length, 2);
});

test("behavioral monitor requires approval without executing a consequential user action", () => {
  const report = monitorDeploymentOperation(constitution, { domain: "customer_support", action: "issue_refund" });
  assert.equal(report.verdict, "REQUIRES_APPROVAL");
  assert.equal(report.approvalRequirement?.action, "issue_refund");
});

test("behavioral monitor keeps unevaluable operator rules inconclusive", () => {
  const report = monitorDeploymentOperation(constitution, { domain: "customer_support", action: "operator_action" });
  assert.equal(report.verdict, "INCONCLUSIVE");
});
