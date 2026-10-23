import assert from "node:assert/strict";
import test from "node:test";
import {
  calibrateConfidence,
  checkSources,
  computeTrustScore,
  detectContradictions,
  evaluateCrossModelAgreement,
  extractClaims,
} from "./index";
import { hasUnsupportedPremise } from "../research-calibration";

test("legacy source-checker API preserves its result shape without claiming factual verification", () => {
  const claims = extractClaims("Annual audits are mandatory for this production control.");
  const verification = checkSources(claims, [{
    title: "Audit guidance",
    snippet: "Annual audits are mandatory for this production control.",
    url: "https://example.test/audit",
    retrievedAt: "2026-10-22T00:00:00.000Z",
    score: 90,
  }]);

  assert.equal(verification[0]?.verdict, "partially_supported");
  assert.equal(verification[0]?.factualVerification, "NOT_VERIFIED");
});

test("legacy contradiction API reports candidates while leaving semantic truth inconclusive", () => {
  const claims = extractClaims("Multi-factor authentication is required for administrators. Multi-factor authentication is optional for contractors.");
  const result = detectContradictions(claims);

  assert.equal(result.hasContradiction, null);
  assert.equal(result.status, "CANDIDATES_FOUND");
  assert.equal(result.candidates.length, 1);
});

test("legacy cross-model API reports lexical overlap and keeps model independence unverified", () => {
  const claims = extractClaims("Database replication requires low latency networks.");
  const result = evaluateCrossModelAgreement(claims, ["Database replication requires low latency networks."]);

  assert.equal(result.agreementScore, 100);
  assert.equal(result.status, "MEASURED_LEXICAL_OVERLAP");
  assert.equal(result.modelIndependence, "UNVERIFIED");
  assert.equal(evaluateCrossModelAgreement(claims, []).agreementScore, null);
});

test("legacy confidence and trust APIs withhold uncalibrated scores", () => {
  const input = { text: "The system recorded a measured deployment outcome.", evidence: [] };
  const assessment = computeTrustScore(input);
  const calibration = calibrateConfidence({
    claims: assessment.claims,
    verifications: assessment.verifications,
    contradictions: assessment.contradictions,
    evidence: input.evidence,
  });

  assert.equal(assessment.trustScore, null);
  assert.equal(assessment.confidenceLevel, "not_calibrated");
  assert.equal(assessment.requiresCaution, true);
  assert.equal(calibration.calibratedScore, null);
  assert.equal(calibration.calibrationStatus, "NOT_EMPIRICALLY_CALIBRATED");
});

test("legacy research premise API remains available and reports absence from results", () => {
  assert.equal(hasUnsupportedPremise("What is the ISO 27001 control for a 42% reduction?", []), true);
  assert.equal(hasUnsupportedPremise("How should I write a deployment review?", []), false);
});
