import type { EvidenceRecord } from "./grounded-types";

function evidenceCorpus(evidence: EvidenceRecord[]): string {
  return evidence.map((item) => `${item.title} ${item.snippet}`).join(" ").toLowerCase();
}

function citationAnchorsMissingFromEvidence(question: string, corpus: string): boolean {
  const citationPattern = /\b(?:Section|Sec\.?|Regulation|Reg\.?|Article|Art\.?|Rule|Circular(?:\s+No\.?)?|Schedule|Clause|Cap\.?)\s+(?:No\.?\s*)?\d+[A-Za-z0-9()./-]*\b/gi;
  const citations = (question.match(citationPattern) ?? [])
    .map((c) => c.replace(/\s+/g, " ").replace(/[.,;:!?]+$/, "").toLowerCase())
    .filter(Boolean);
  if (citations.length === 0) return false;
  return citations.some((citation) => !corpus.includes(citation));
}

function alphanumericCodesMissingFromEvidence(question: string, corpus: string): boolean {
  const codes = (question.match(/\b\d+[A-Za-z]+\b/g) ?? [])
    .filter((code) => !/^\d+(?:st|nd|rd|th)$/i.test(code))
    .map((code) => code.toLowerCase());
  if (codes.length === 0) return false;
  return codes.some((code) => !corpus.includes(code));
}

function namedTermsMissingFromEvidence(question: string, corpus: string): boolean {
  const genericTerms = new Set([
    "a", "an", "are", "can", "could", "did", "does", "how", "help", "is", "please",
    "should", "tell", "the", "when", "what", "why", "under",
  ]);
  const namedTerms = (question.match(/\b(?:ISO\s+\d{3,}|[A-Z][a-z]+(?:\s+v(?:s\.?|ersus)\s+[A-Z][a-z]+)?|[A-Z]{2,}\s+\d{3,})\b/g) ?? [])
    .filter((term) => !genericTerms.has(term.toLowerCase()));
  return namedTerms.some((term) => !corpus.includes(term.toLowerCase()));
}

function numericPremiseMissingFromEvidence(question: string, corpus: string): boolean {
  const numericClaims = question.match(/\b\d{1,3}(?:,\d{3})+(?:\.\d+)?%?\b|\b\d+(?:\.\d+)?%?\b/g) ?? [];
  if (numericClaims.length === 0) return false;

  const normalizedCorpus = corpus.replace(/\s+(?=%)/g, "");
  const unformattedCorpus = normalizedCorpus.replace(/,/g, "");
  return numericClaims.some((claim) => {
    const lower = claim.toLowerCase();
    const unformatted = lower.replace(/,/g, "");
    return !normalizedCorpus.includes(lower) && !unformattedCorpus.includes(unformatted);
  });
}

/**
 * Returns true when a named, statutory, alphanumeric, or numeric question anchor
 * is absent from retrieved text. Its absence is not proof that a premise is false.
 */
export function hasPremiseNotFoundInResults(question: string, evidence: EvidenceRecord[]): boolean {
  if (evidence.length === 0) return true;
  const corpus = evidenceCorpus(evidence);
  return (
    citationAnchorsMissingFromEvidence(question, corpus) ||
    alphanumericCodesMissingFromEvidence(question, corpus) ||
    namedTermsMissingFromEvidence(question, corpus) ||
    numericPremiseMissingFromEvidence(question, corpus)
  );
}
