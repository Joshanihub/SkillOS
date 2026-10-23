import type { ExtractedClaim, OppositionPatternMatch } from "./types";
import { findOppositionPatternCandidates } from "./opposition-patterns";

export interface ContradictionPair extends OppositionPatternMatch {
  claimA: string;
  claimB: string;
  severity: "high" | "medium" | "low";
}

/**
 * `hasContradiction` remains null for compatibility with the old surface:
 * keyword opposition can identify review candidates, but cannot prove a
 * contradiction or prove that no contradiction exists.
 */
export interface ContradictionResult {
  hasContradiction: null;
  pairs: ContradictionPair[];
  candidates: OppositionPatternMatch[];
  status: "CANDIDATES_FOUND" | "NO_PATTERN_FOUND_NOT_PROOF_OF_ABSENCE";
}

/** @deprecated Use findOppositionPatternCandidates; results are candidates, not contradiction verdicts. */
export function detectContradictions(claims: ExtractedClaim[]): ContradictionResult {
  const result = findOppositionPatternCandidates(claims);
  const pairs = result.candidates.map((candidate) => ({
    ...candidate,
    claimA: candidate.textA,
    claimB: candidate.textB,
    severity: candidate.patternStrength,
  }));
  return {
    hasContradiction: null,
    pairs,
    candidates: result.candidates,
    status: result.hasCandidates ? "CANDIDATES_FOUND" : "NO_PATTERN_FOUND_NOT_PROOF_OF_ABSENCE",
  };
}
