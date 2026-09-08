import type { EvidenceRecord, GroundedAnswer, GroundedClaim } from "./grounded-types";

const HIGH_STAKES = /\b(health|medical|medicine|legal|law|financial|finance|investment|tax|regulation)\b/i;

export function guardGroundedAnswer(input: Omit<GroundedAnswer, "confidence" | "limitations" | "requiresCaution" | "sectionEvidence">): Pick<GroundedAnswer, "confidence" | "limitations" | "requiresCaution" | "claims"> {
  const evidence = input.evidence;
  const hasEvidence = (claim: GroundedClaim): boolean => claim.evidenceIndexes.some((index) => Number.isInteger(index) && index >= 0 && index < evidence.length);
  const citedClaims = input.claims.filter((claim) => claim.status === "cited" && hasEvidence(claim));
  const ungroundedClaims = input.claims.filter((claim) => !hasEvidence(claim));
  const inferredClaims = input.claims.filter((claim) => claim.status === "inferred");
  const citedEvidenceIndexes = new Set(citedClaims.flatMap((claim) => claim.evidenceIndexes).filter((index) => Number.isInteger(index) && index >= 0 && index < evidence.length));
  const citedEvidence = [...citedEvidenceIndexes].map((index) => evidence[index]);
  const sourceQuality = citedEvidence.length
    ? citedEvidence.reduce((sum, item) => sum + Math.max(0, Math.min(100, Number.isFinite(item.score) ? item.score : 0)), 0) / citedEvidence.length
    : 0;
  const coverage = input.claims.length ? citedClaims.length / input.claims.length : 0;
  const confidence = Math.round(Math.min(100, sourceQuality * 0.6 + coverage * 40));
  const limitations: string[] = [];

  if (!evidence.length) limitations.push("No evidence was retrieved, so no answer should be treated as verified.");
  if (ungroundedClaims.length) limitations.push(`${ungroundedClaims.length} claim${ungroundedClaims.length === 1 ? " does" : "s do"} not point to retrieved evidence.`);
  if (inferredClaims.length) limitations.push(`${inferredClaims.length} claim${inferredClaims.length === 1 ? " is" : "s are"} inferred rather than directly supported by a source.`);
  if (confidence < 70) limitations.push("Evidence coverage or source quality is limited; verify before acting.");
  if (HIGH_STAKES.test(`${input.question} ${input.industry ?? ""}`)) limitations.push("This is a high-stakes topic. Use primary sources and qualified professional advice before acting.");

  return { claims: input.claims, confidence, limitations, requiresCaution: confidence < 70 || ungroundedClaims.length > 0 || inferredClaims.length > 0 || HIGH_STAKES.test(`${input.question} ${input.industry ?? ""}`) };
}

export function extractiveClaims(evidence: EvidenceRecord[]): GroundedClaim[] {
  return evidence.slice(0, 4).map((item, index) => ({ content: item.snippet.split(/(?<=[.!?])\s+/)[0]?.trim() || item.snippet, status: "cited", evidenceIndexes: [index] }));
}
