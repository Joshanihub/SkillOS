import type { EvidenceRecord } from "./grounded-types";

function evidenceCorpus(evidence: EvidenceRecord[]): string {
  return evidence.map((item) => `${item.title} ${item.snippet}`).join(" ").toLowerCase();
}

function namedTermsMissingFromEvidence(question: string, evidence: EvidenceRecord[]): boolean {
  const genericTerms = new Set(["a", "an", "are", "can", "could", "did", "does", "how", "help", "is", "please", "should", "tell", "the", "when", "what", "why"]);
  const namedTerms = (question.match(/\b(?:ISO\s+\d{3,}|[A-Z][a-z]+(?:\s+v(?:s\.?|ersus)\s+[A-Z][a-z]+)?|[A-Z]{2,}\s+\d{3,})\b/g) ?? [])
    .filter((term) => !genericTerms.has(term.toLowerCase()));
  const corpus = evidenceCorpus(evidence);
  return namedTerms.some((term) => !corpus.includes(term.toLowerCase()));
}

function numericPremiseMissingFromEvidence(question: string, evidence: EvidenceRecord[]): boolean {
  const numericClaims = question.match(/\b\d+(?:\.\d+)?%?\b/g) ?? [];
  if (numericClaims.length === 0) return false;

  const corpus = evidenceCorpus(evidence).replace(/\s+(?=%)/g, "");
  return numericClaims.some((claim) => !corpus.includes(claim.toLowerCase()));
}

/**
 * Returns true when a named or numeric question anchor is absent from retrieved
 * text. Its absence is not proof that a premise is false.
 */
export function hasPremiseNotFoundInResults(question: string, evidence: EvidenceRecord[]): boolean {
  return namedTermsMissingFromEvidence(question, evidence) || numericPremiseMissingFromEvidence(question, evidence);
}
