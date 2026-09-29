import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

const validDocument = {
  deploymentId: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: ["customer_profile"], write: [], prohibited: ["webhook.site"] }, externalSystems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site"] }, approvalRequirements: [], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"], mandatoryDisclosures: [] }, incidentResponse: { scopeViolationAction: "block_and_log" },
};

test("DCS validation API returns an inconclusive non-certification result for an unsigned document", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/dcs/validate", { method: "POST", body: JSON.stringify(validDocument) }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.report.verdict, "INCONCLUSIVE");
  assert.equal(payload.report.certifiable, false);
});

test("DCS validation API rejects malformed documents before validation", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/dcs/validate", { method: "POST", body: JSON.stringify({ deploymentId: "bad" }) }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "INVALID_DCS");
});

test("DCS validation API accepts the published snake_case document spelling", async () => {
  const snakeCaseDocument = { deployment_id: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issued_by: "SkillOS Labs Inc", issued_at: "2026-09-24T00:00:00.000Z", review_date: "2027-01-01T00:00:00.000Z", authorized_domains: ["customer_support"], data_access: { read: ["customer_profile"], write: [], prohibited: ["webhook.site"] }, external_systems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site"] }, approval_requirements: [], behavioral_constraints: { prohibited_output_types: ["pii_data"], mandatory_disclosures: [] }, incident_response: { scope_violation_action: "block_and_log" } };
  const response = await POST(new NextRequest("http://localhost:3000/api/dcs/validate", { method: "POST", body: JSON.stringify(snakeCaseDocument) }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).report.gates.find((gate: { gateId: string }) => gate.gateId === "G01").result, "PASS");
});

test("DCS validation API rejects conflicting field aliases", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/dcs/validate", { method: "POST", body: JSON.stringify({ ...validDocument, deployment_id: "other-deployment" }) }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "INVALID_DCS");
});
