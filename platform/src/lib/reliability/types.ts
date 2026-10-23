import type { EvidenceRecord } from "../grounded-types";

export type ClaimCategory = "factual" | "statistical" | "inferential" | "prescriptive";

export interface ExtractedClaim {
  id: string;
  text: string;
  category: ClaimCategory;
  offset?: { start: number; end: number };
}

export type LexicalMatchBand = "high_overlap" | "partial_overlap" | "low_overlap" | "polarity_mismatch_candidate" | "no_evidence";

export interface SourceMatchHeuristicResult {
  claimId: string;
  claimText: string;
  matchBand: LexicalMatchBand;
  matchedEvidenceIndex?: number;
  evidenceSnippet?: string;
  evidenceUrl?: string;
  similarityScore: number;
  rationale: string;
}

export interface OppositionPatternMatch {
  textA: string;
  textB: string;
  patternStrength: "high" | "medium" | "low";
  explanation: string;
}

export interface OppositionPatternResult {
  hasCandidates: boolean;
  candidates: OppositionPatternMatch[];
}

export interface ResponseOverlapResult {
  status: "MEASURED" | "NOT_MEASURED";
  lexicalOverlapPercent: number | null;
  overlappingClaims: string[];
  claimsWithoutOverlap: Array<{ claim: string; explanation: string }>;
}

export interface HeuristicPenalties {
  lowOverlapSignals: number;
  oppositionPatternSignals: number;
  missingPublicationDate: number;
  highStakesTopic: number;
}

export interface EvidenceConsistencyHeuristic {
  rawScore: number;
  penaltyTotal: number;
  penalties: HeuristicPenalties;
  heuristicScore: number;
}

export interface EvidenceConsistencyHeuristicResult {
  heuristicScore: number;
  heuristicBand: "high" | "medium" | "low" | "critical_warning";
  claims: ExtractedClaim[];
  sourceMatches: SourceMatchHeuristicResult[];
  oppositionPatterns: OppositionPatternResult;
  responseOverlap?: ResponseOverlapResult;
  heuristic: EvidenceConsistencyHeuristic;
  limitations: string[];
  requiresCaution: boolean;
}

export interface EvidenceConsistencyHeuristicInput {
  text: string;
  evidence: EvidenceRecord[];
  topic?: string;
  industry?: string;
  alternativeResponses?: string[];
}
