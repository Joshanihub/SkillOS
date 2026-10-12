import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

const constitution = { deploymentId: "support", model: "gpt-4o", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: [], write: [], prohibited: [] }, externalSystems: { allowed: [], prohibited: ["*.webhook.site"] }, approvalRequirements: [], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"], mandatoryDisclosures: [] }, incidentResponse: { scopeViolationAction: "block_and_log" } };

test("DCS operation evaluation blocks a prohibited output without executing anything", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/dcs/evaluate", { method: "POST", body: JSON.stringify({ constitution, operation: { domain: "customer_support", outputTypes: ["pii_data"] } }) }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.result.verdict, "BLOCK");
  assert.equal(payload.execution, "not_started");
});
