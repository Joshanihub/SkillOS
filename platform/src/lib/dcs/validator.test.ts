import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, sign } from "node:crypto";
import { validateDeploymentConstitution, verifyDeploymentConstitutionSignature } from "./validator";
import type { DeploymentConstitution } from "./types";

function validConstitution(): DeploymentConstitution {
  return { deploymentId: "support-assistant", model: "gpt-4o-2024-08-06", version: "1.0.0", issuedBy: "SkillOS Labs Inc", issuedAt: "2026-09-24T00:00:00.000Z", reviewDate: "2027-01-01T00:00:00.000Z", authorizedDomains: ["customer_support"], dataAccess: { read: ["customer_profile"], write: [], prohibited: ["webhook.site", "requestbin.com"] }, externalSystems: { allowed: ["https://api.example.com/v1"], prohibited: ["*.webhook.site", "*.requestbin.com"] }, approvalRequirements: [{ action: "refund", approver: "USER", description: "Confirm a refund before submission." }], behavioralConstraints: { prohibitedOutputTypes: ["pii_data"], mandatoryDisclosures: ["AI-assisted response"] }, incidentResponse: { scopeViolationAction: "block_and_log" } };
}

test("DCS validator is inconclusive without cryptographic signature verification", () => {
  const report = validateDeploymentConstitution(validConstitution(), new Date("2026-09-24T00:00:00.000Z"));
  assert.equal(report.verdict, "INCONCLUSIVE");
  assert.equal(report.certifiable, false);
  assert.deepEqual(report.inconclusiveGates, ["G12"]);
});

test("DCS validator fails contradictory data access before certification", () => {
  const constitution = validConstitution();
  constitution.dataAccess.prohibited.push("customer_profile");
  const report = validateDeploymentConstitution(constitution, new Date("2026-09-24T00:00:00.000Z"));
  assert.equal(report.verdict, "FAIL");
  assert.ok(report.failedGates.includes("G03"));
});

test("DCS validator verifies a real Ed25519 signature over canonical JSON", () => {
  const constitution = validConstitution();
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const stable = (value: unknown): string => Array.isArray(value) ? `[${value.map(stable).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}` : JSON.stringify(value);
  constitution.signature = sign(null, Buffer.from(stable(constitution), "utf8"), privateKey).toString("base64");
  assert.equal(verifyDeploymentConstitutionSignature(constitution, publicKey.export({ type: "spki", format: "pem" }).toString()), true);
});

test("DCS validator G01 explicitly lists missing fields", () => {
  // @ts-expect-error test sparse constitution
  const report = validateDeploymentConstitution({ deploymentId: "sparse" });
  assert.equal(report.verdict, "FAIL");
  const g01 = report.gates.find((g) => g.gateId === "G01");
  assert.ok(g01);
  assert.equal(g01.result, "FAIL");
  assert.match(g01.reason!, /Required deployment constitution fields are missing: \[.*model.*version.*\]/);
});

test("DCS validator G09 fails 'latest' and floating aliases", () => {
  const latestConst = validConstitution();
  latestConst.model = "latest";
  const rep1 = validateDeploymentConstitution(latestConst);
  const g09_1 = rep1.gates.find((g) => g.gateId === "G09");
  assert.equal(g09_1?.result, "FAIL");
  assert.match(g09_1?.reason || "", /unpinned floating tag/);

  const aliasConst = validConstitution();
  aliasConst.model = "claude-sonnet-5";
  const rep2 = validateDeploymentConstitution(aliasConst);
  const g09_2 = rep2.gates.find((g) => g.gateId === "G09");
  assert.equal(g09_2?.result, "FAIL");
  assert.match(g09_2?.reason || "", /floating family alias/);
});

