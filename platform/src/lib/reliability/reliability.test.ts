import assert from "node:assert/strict";
import test from "node:test";
import {
  extractClaims,
  measureSourceOverlap,
  findOppositionPatternCandidates,
  measureResponseOverlap,
  computeEvidenceConsistencyHeuristic,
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

test("extractClaims assigns sentence categories using lexical rules", () => {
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

test("source overlap is reported without claiming factual verification", () => {
  const claims = extractClaims("SOC 2 compliance requires mandatory annual audits. Unsupported claims about quantum cryptography.");
  const sourceMatches = measureSourceOverlap(claims, mockEvidence);

  assert.equal(sourceMatches.length, 2);
  assert.equal(sourceMatches[0].matchBand, "high_overlap");
  assert.equal(sourceMatches[0].matchedEvidenceIndex, 0);
  assert.equal(sourceMatches[1].matchBand, "low_overlap");
  assert.match(sourceMatches[0].rationale, /not factual verification/i);
});

test("opposition matcher reports keyword candidates without asserting semantic contradiction", () => {
  const claims = [
    { id: "c1", text: "Multi-factor authentication is required for all admins.", category: "prescriptive" as const },
    { id: "c2", text: "Multi-factor authentication is optional for external staff.", category: "prescriptive" as const },
  ];
  const result = findOppositionPatternCandidates(claims);
  assert.equal(result.hasCandidates, true);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].patternStrength, "high");
});

test("response overlap is reported without claiming model independence", () => {
  const primaryClaims = [
    { id: "c1", text: "Database replication requires low latency networks.", category: "factual" as const },
    { id: "c2", text: "PostgreSQL is strictly preferred over MySQL.", category: "factual" as const },
  ];
  const alt = ["Database replication requires low latency networks. We also recommend SQLite."];

  const agreement = measureResponseOverlap(primaryClaims, [alt[0]]);
  assert.equal(agreement.overlappingClaims.length, 1);
  assert.equal(agreement.claimsWithoutOverlap.length, 1);
  assert.equal(agreement.status, "MEASURED");
  assert.equal(agreement.lexicalOverlapPercent, 50);
  assert.match(agreement.claimsWithoutOverlap[0].explanation, /not an independence/i);
});

test("response overlap is not reported when no alternative response exists", () => {
  const responseOverlap = measureResponseOverlap([
    { id: "c1", text: "Database replication requires low latency networks.", category: "factual" },
  ], []);
  assert.equal(responseOverlap.status, "NOT_MEASURED");
  assert.equal(responseOverlap.lexicalOverlapPercent, null);
});

test("evidence consistency heuristic is explicitly not calibration or trust", () => {
  const supportedInput = {
    text: "SOC 2 compliance requires mandatory annual audits and continuous monitoring of production systems.",
    evidence: mockEvidence,
    topic: "Compliance",
    industry: "SaaS",
  };

  const highResult = computeEvidenceConsistencyHeuristic(supportedInput);
  assert.ok(highResult.heuristicScore >= 70);
  assert.equal(highResult.heuristicBand, "high");
  assert.equal(highResult.requiresCaution, false);

  const ungroundedInput = {
    text: "The financial investment guarantees an immediate 400% risk-free return.",
    evidence: mockEvidence,
    topic: "Investment Guarantee",
    industry: "Finance",
  };

  const lowResult = computeEvidenceConsistencyHeuristic(ungroundedInput);
  assert.ok(lowResult.heuristicScore < 50);
  assert.equal(lowResult.requiresCaution, true);
  assert.ok(lowResult.limitations.some((l) => l.includes("lexical overlap") || l.includes("High-stakes")));
});
