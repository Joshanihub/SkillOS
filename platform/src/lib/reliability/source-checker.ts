import type { EvidenceRecord } from "../grounded-types";
import type { ExtractedClaim } from "./types";
import { measureSourceOverlap } from "./source-overlap";

export type VerificationVerdict = "supported" | "partially_supported" | "unsupported" | "contradicted";

/**
 * Backwards-compatible result shape for callers of the former source checker.
 * `verdict` is a lexical triage label only; `factualVerification` is always
 * NOT_VERIFIED because overlap cannot establish a claim's truth.
 */
export interface SourceVerification {
  claimId: string;
  claimText: string;
  verdict: VerificationVerdict;
  factualVerification: "NOT_VERIFIED";
  matchedEvidenceIndex?: number;
  evidenceSnippet?: string;
  evidenceUrl?: string;
  similarityScore: number;
  rationale: string;
}

/** @deprecated Use measureSourceOverlap; this compatibility function does not verify facts. */
export function checkSources(claims: ExtractedClaim[], evidence: EvidenceRecord[]): SourceVerification[] {
  return measureSourceOverlap(claims, evidence).map((match) => ({
    claimId: match.claimId,
    claimText: match.claimText,
    verdict: match.matchBand === "high_overlap" || match.matchBand === "partial_overlap"
      ? "partially_supported"
      : "unsupported",
    factualVerification: "NOT_VERIFIED",
    ...(match.matchedEvidenceIndex === undefined ? {} : { matchedEvidenceIndex: match.matchedEvidenceIndex }),
    ...(match.evidenceSnippet === undefined ? {} : { evidenceSnippet: match.evidenceSnippet }),
    ...(match.evidenceUrl === undefined ? {} : { evidenceUrl: match.evidenceUrl }),
    similarityScore: match.similarityScore,
    rationale: `${match.rationale} The legacy verdict is a lexical triage label, not factual verification.`,
  }));
}
