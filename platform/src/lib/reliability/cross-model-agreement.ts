import type { ExtractedClaim } from "./types";
import { measureResponseOverlap } from "./response-overlap";

export interface CrossModelAgreementResult {
  /** Null when no alternatives were supplied; otherwise lexical overlap, not semantic agreement. */
  agreementScore: number | null;
  consensusClaims: string[];
  divergentClaims: Array<{ claim: string; divergenceExplanation: string }>;
  status: "MEASURED_LEXICAL_OVERLAP" | "NOT_MEASURED";
  modelIndependence: "UNVERIFIED";
}

/** @deprecated Use measureResponseOverlap; model identity and independence are not checked here. */
export function evaluateCrossModelAgreement(
  primaryClaims: ExtractedClaim[],
  alternativeResponses: string[],
): CrossModelAgreementResult {
  const overlap = measureResponseOverlap(primaryClaims, alternativeResponses);
  return {
    agreementScore: overlap.lexicalOverlapPercent,
    consensusClaims: overlap.overlappingClaims,
    divergentClaims: overlap.claimsWithoutOverlap.map(({ claim, explanation }) => ({
      claim,
      divergenceExplanation: explanation,
    })),
    status: overlap.status === "MEASURED" ? "MEASURED_LEXICAL_OVERLAP" : "NOT_MEASURED",
    modelIndependence: "UNVERIFIED",
  };
}
