import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import { normalizeDeploymentDocument, validateDeploymentDocument, verifyDeploymentSignature } from "./validate-deployment";

test("CLI DCS validator does not certify without signature verification", () => {
  const report = validateDeploymentDocument({ deploymentId: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: ["customer_profile"], write: [], prohibited: ["webhook.site"] }, externalSystems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site"] }, approvalRequirements: [], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"] }, incidentResponse: { scopeViolationAction: "block_and_log" } }, new Date("2026-09-24T00:00:00.000Z"));
  assert.equal(report.verdict, "INCONCLUSIVE");
  assert.equal(report.certifiable, false);
});

test("CLI DCS validator verifies an Ed25519 signature when the registry key is supplied", () => {
  const document = { deploymentId: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: ["customer_profile"], write: [], prohibited: ["webhook.site"] }, externalSystems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site"] }, approvalRequirements: [], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"] }, incidentResponse: { scopeViolationAction: "block_and_log" } };
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const stable = (value: unknown): string => Array.isArray(value) ? `[${value.map(stable).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}` : JSON.stringify(value);
  const signedDocument = { ...document, signature: sign(null, Buffer.from(stable(document), "utf8"), privateKey).toString("base64") };
  assert.equal(verifyDeploymentSignature(signedDocument, publicKey.export({ type: "spki", format: "pem" }).toString()), true);
});

test("CLI DCS validator rejects incomplete operator-rule approvals", () => {
  const report = validateDeploymentDocument({ deploymentId: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: ["customer_profile"], write: [], prohibited: ["webhook.site"] }, externalSystems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site"] }, approvalRequirements: [{ approver: "OPERATOR_RULE" }], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"] }, incidentResponse: { scopeViolationAction: "block_and_log" } }, new Date("2026-09-24T00:00:00.000Z"));
  assert.equal(report.gates.find((gate) => gate.id === "G05")?.result, "FAIL");
});

test("CLI normalizes the published snake_case document form before validation", () => {
  const document = normalizeDeploymentDocument({ deployment_id: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issued_by: "SkillOS Labs Inc", issued_at: "2026-09-24T00:00:00.000Z", review_date: "2027-01-01T00:00:00.000Z", authorized_domains: ["customer_support"], data_access: { read: ["customer_profile"], write: [], prohibited: ["webhook.site"] }, external_systems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site"] }, approval_requirements: [], behavioral_constraints: { prohibited_output_types: ["pii_data"], mandatory_disclosures: [] }, incident_response: { scope_violation_action: "block_and_log" } });
  assert.equal(validateDeploymentDocument(document, new Date("2026-09-24T00:00:00.000Z")).gates.find((gate) => gate.id === "G01")?.result, "PASS");
});

test("CLI rejects conflicting DCS field aliases", () => {
  assert.throws(() => normalizeDeploymentDocument({ deploymentId: "one", deployment_id: "two" }), /aliases conflict/);
});
