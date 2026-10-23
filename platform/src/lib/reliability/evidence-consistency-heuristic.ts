import type { EvidenceRecord } from "../grounded-types";
import type { EvidenceConsistencyHeuristic, OppositionPatternResult, ExtractedClaim, SourceMatchHeuristicResult } from "./types";

const HIGH_STAKES_REGEX = /\b(health|medical|medicine|legal|law|financial|finance|investment|tax|regulation|compliance)\b/i;

export interface EvidenceConsistencySignals {
  claims: ExtractedClaim[];
  sourceMatches: SourceMatchHeuristicResult[];
  oppositionPatterns: OppositionPatternResult;
  evidence: EvidenceRecord[];
  topic?: string;
  industry?: string;
}

/**
 * Computes a deterministic evidence-consistency heuristic. The score has not
 * been empirically calibrated against labeled claims and must not be presented
 * as probability, confidence, accuracy, or trust.
 */
export function scoreEvidenceConsistencyHeuristic(input: EvidenceConsistencySignals): EvidenceConsistencyHeuristic {
  const { claims, sourceMatches, oppositionPatterns, evidence, topic = "", industry = "" } = input;

  if (claims.length === 0 || evidence.length === 0) {
    return {
      rawScore: 0,
      penaltyTotal: 0,
      penalties: {
        lowOverlapSignals: 0,
        oppositionPatternSignals: 0,
        missingPublicationDate: 0,
        highStakesTopic: 0,
      },
      heuristicScore: 0,
    };
  }

  // Provider relevance scores are ranking signals, not source-quality measures.
  const averageProviderRankingScore =
    evidence.reduce((sum, e) => sum + Math.max(0, Math.min(100, Number.isFinite(e.score) ? e.score : 50)), 0) /
    evidence.length;

  // Measure lexical overlap only; this is not evidence coverage or verification.
  const highOverlapCount = sourceMatches.filter((match) => match.matchBand === "high_overlap").length;
  const partialOverlapCount = sourceMatches.filter((match) => match.matchBand === "partial_overlap").length;
  const lowOverlapCount = sourceMatches.filter((match) => match.matchBand === "low_overlap" || match.matchBand === "no_evidence").length;
  const polarityMismatchCount = sourceMatches.filter((match) => match.matchBand === "polarity_mismatch_candidate").length;

  const overlapRatio = (highOverlapCount + partialOverlapCount * 0.5) / claims.length;

  // Heuristic combines provider ranking (50%) and lexical overlap (50%).
  // These weights are provisional and have no empirical calibration evidence.
  const rawScore = Math.round(averageProviderRankingScore * 0.5 + overlapRatio * 50);

  // Penalties calculation
  const lowOverlapPenalty = lowOverlapCount * 20 + polarityMismatchCount * 30;

  let oppositionPatternPenalty = 0;
  for (const candidate of oppositionPatterns.candidates) {
    if (candidate.patternStrength === "high") oppositionPatternPenalty += 30;
    else if (candidate.patternStrength === "medium") oppositionPatternPenalty += 15;
    else oppositionPatternPenalty += 5;
  }

  const hasPublishedDate = evidence.some((e) => Boolean(e.publishedAt));
  const missingPublicationDatePenalty = hasPublishedDate ? 0 : 10;

  // High stakes penalty
  let highStakesPenalty = 0;
  const isHighStakes = HIGH_STAKES_REGEX.test(`${topic} ${industry}`);
  if (isHighStakes && (lowOverlapCount > 0 || overlapRatio < 0.9)) {
    highStakesPenalty = 15;
  }

  const penaltyTotal = Math.min(rawScore, lowOverlapPenalty + oppositionPatternPenalty + missingPublicationDatePenalty + highStakesPenalty);
  const heuristicScore = Math.max(0, rawScore - penaltyTotal);

  return {
    rawScore,
    penaltyTotal,
    penalties: {
      lowOverlapSignals: lowOverlapPenalty,
      oppositionPatternSignals: oppositionPatternPenalty,
      missingPublicationDate: missingPublicationDatePenalty,
      highStakesTopic: highStakesPenalty,
    },
    heuristicScore,
  };
}
