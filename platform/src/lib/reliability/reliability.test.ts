import assert from "node:assert/strict";
import test from "node:test";
import {
  extractClaims,
  checkSources,
  detectContradictions,
  evaluateCrossModelAgreement,
  calibrateConfidence,
  computeTrustScore,
} from "./index";
import type { EvidenceRecord } from "../grounded-types";

const mockEvidence: EvidenceRecord[] = [
  {
    title: "SOC 2 Type II Security Standard",
    url: "https://example.com/soc2",
    snippet: "SOC 2 compliance requires mandatory annual audits and continuous monitoring of production systems.",
    score: 95,
    publishedAt: "2026-05-15T00:00:00.000Z",
    retrievedAt: "2026-09-01T00:00:00.000Z",
  },
  {
    title: "Cloud Architecture Report",
    url: "https://example.com/cloud",
    snippet: "Data egress costs increased by 40% when multi-region replication was enabled.",
    score: 88,
    publishedAt: "2026-06-01T00:00:00.000Z",
    retrievedAt: "2026-09-01T00:00:00.000Z",
  },
];

test("extractClaims categorizes claims into statistical, prescriptive, and factual types", () => {
  const text = `
    SOC 2 compliance requires mandatory annual audits.
    Data egress costs increased by 40% across regions.
    The primary database runs on PostgreSQL.
  `;
  const claims = extractClaims(text);
  assert.equal(claims.length, 3);
  assert.equal(claims[0].category, "prescriptive");
  assert.equal(claims[1].category, "statistical");
  assert.equal(claims[2].category, "factual");
});

test("checkSources verifies supported and unsupported claims against evidence", () => {
  const claims = extractClaims("SOC 2 compliance requires mandatory annual audits. Unsupported claims about quantum cryptography.");
  const verifications = checkSources(claims, mockEvidence);

  assert.equal(verifications.length, 2);
  assert.equal(verifications[0].verdict, "supported");
  assert.equal(verifications[0].matchedEvidenceIndex, 0);
  assert.equal(verifications[1].verdict, "unsupported");
});

test("detectContradictions flags diametrically opposed assertions", () => {
  const claims = [
    { id: "c1", text: "Multi-factor authentication is required for all admins.", category: "prescriptive" as const, confidence: 0.9 },
    { id: "c2", text: "Multi-factor authentication is optional for external staff.", category: "prescriptive" as const, confidence: 0.9 },
  ];
  const result = detectContradictions(claims);
  assert.equal(result.hasContradiction, true);
  assert.equal(result.pairs.length, 1);
  assert.equal(result.pairs[0].severity, "high");
});

test("evaluateCrossModelAgreement identifies consensus and divergence", () => {
  const primaryClaims = [
    { id: "c1", text: "Database replication requires low latency networks.", category: "factual" as const, confidence: 0.9 },
    { id: "c2", text: "PostgreSQL is strictly preferred over MySQL.", category: "factual" as const, confidence: 0.9 },
  ];
  const alt = ["Database replication requires low latency networks. We also recommend SQLite."];

  const agreement = evaluateCrossModelAgreement(primaryClaims, [alt[0]]);
  assert.equal(agreement.consensusClaims.length, 1);
  assert.equal(agreement.divergentClaims.length, 1);
  assert.equal(agreement.agreementScore, 50);
});

test("computeTrustScore delivers end-to-end calibrated scoring with actionable limitations", () => {
  const supportedInput = {
    text: "SOC 2 compliance requires mandatory annual audits and continuous monitoring of production systems.",
    evidence: mockEvidence,
    topic: "Compliance",
    industry: "SaaS",
  };

  const highResult = computeTrustScore(supportedInput);
  assert.ok(highResult.trustScore >= 70);
  assert.equal(highResult.confidenceLevel, "high");
  assert.equal(highResult.requiresCaution, false);

  const ungroundedInput = {
    text: "The financial investment guarantees an immediate 400% risk-free return.",
    evidence: mockEvidence,
    topic: "Investment Guarantee",
    industry: "Finance",
  };

  const lowResult = computeTrustScore(ungroundedInput);
  assert.ok(lowResult.trustScore < 50);
  assert.equal(lowResult.requiresCaution, true);
  assert.ok(lowResult.limitations.some((l) => l.includes("uncorroborated") || l.includes("High-stakes")));
});
