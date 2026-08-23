import type { EvidenceRecord, GroundedAnswer, GroundedClaim } from "./grounded-types";

const HIGH_STAKES = /\b(health|medical|medicine|legal|law|financial|finance|investment|tax|regulation)\b/i;

export function guardGroundedAnswer(input: Omit<GroundedAnswer, "confidence" | "limitations" | "requiresCaution">): Pick<GroundedAnswer, "confidence" | "limitations" | "requiresCaution" | "claims"> {
  const evidence = input.evidence;
  const citedClaims = input.claims.filter((claim) => claim.status === "cited" && claim.evidenceIndexes.some((index) => evidence[index]));
  const unsupported = input.claims.filter((claim) => claim.status === "uncited");
  const sourceQuality = evidence.length ? evidence.reduce((sum, item) => sum + item.score, 0) / evidence.length : 0;
  const coverage = input.claims.length ? citedClaims.length / input.claims.length : 0;
  const confidence = Math.round(Math.min(100, sourceQuality * 0.6 + coverage * 40));
  const limitations: string[] = [];

  if (!evidence.length) limitations.push("No evidence was retrieved, so no answer should be treated as verified.");
  if (unsupported.length) limitations.push(`${unsupported.length} claim${unsupported.length === 1 ? " is" : "s are"} explicitly marked uncited.`);
  if (confidence < 70) limitations.push("Evidence coverage or source quality is limited; verify before acting.");
  if (HIGH_STAKES.test(`${input.question} ${input.industry ?? ""}`)) limitations.push("This is a high-stakes topic. Use primary sources and qualified professional advice before acting.");

  return { claims: input.claims, confidence, limitations, requiresCaution: confidence < 70 || HIGH_STAKES.test(`${input.question} ${input.industry ?? ""}`) };
}

export function extractiveClaims(evidence: EvidenceRecord[]): GroundedClaim[] {
  return evidence.slice(0, 4).map((item, index) => ({ content: item.snippet.split(/(?<=[.!?])\s+/)[0]?.trim() || item.snippet, status: "cited", evidenceIndexes: [index] }));
}
