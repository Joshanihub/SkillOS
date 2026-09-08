import type { EvidenceRecord } from "../grounded-types";
import type { ConfidenceCalibration, ContradictionResult, ExtractedClaim, SourceVerification } from "./types";

const HIGH_STAKES_REGEX = /\b(health|medical|medicine|legal|law|financial|finance|investment|tax|regulation|compliance)\b/i;

export interface CalibratorInput {
  claims: ExtractedClaim[];
  verifications: SourceVerification[];
  contradictions: ContradictionResult;
  evidence: EvidenceRecord[];
  topic?: string;
  industry?: string;
}

/**
 * Calibrates raw confidence into an empirically rigorous trust score, penalizing ungrounded claims,
 * internal contradictions, missing/stale timestamps, and high-stakes ambiguities.
 */
export function calibrateConfidence(input: CalibratorInput): ConfidenceCalibration {
  const { claims, verifications, contradictions, evidence, topic = "", industry = "" } = input;

  if (claims.length === 0 || evidence.length === 0) {
    return {
      rawScore: 0,
      penaltyTotal: 0,
      penalties: {
        unsupportedClaims: 0,
        contradictions: 0,
        staleOrMissingDates: 0,
        highStakesTopic: 0,
      },
      calibratedScore: 0,
    };
  }

  // Calculate base source quality score
  const avgSourceQuality =
    evidence.reduce((sum, e) => sum + Math.max(0, Math.min(100, Number.isFinite(e.score) ? e.score : 50)), 0) /
    evidence.length;

  // Calculate supported ratio
  const supportedCount = verifications.filter((v) => v.verdict === "supported").length;
  const partiallySupportedCount = verifications.filter((v) => v.verdict === "partially_supported").length;
  const unsupportedCount = verifications.filter((v) => v.verdict === "unsupported").length;
  const contradictedCount = verifications.filter((v) => v.verdict === "contradicted").length;

  const coverageRatio = (supportedCount + partiallySupportedCount * 0.5) / claims.length;

  // Raw score combining source quality (50%) and evidence coverage (50%)
  const rawScore = Math.round(avgSourceQuality * 0.5 + coverageRatio * 50);

  // Penalties calculation
  let unsupportedPenalty = unsupportedCount * 20 + contradictedCount * 30;

  let contradictionPenalty = 0;
  for (const pair of contradictions.pairs) {
    if (pair.severity === "high") contradictionPenalty += 30;
    else if (pair.severity === "medium") contradictionPenalty += 15;
    else contradictionPenalty += 5;
  }

  // Stale or missing date penalty
  let staleOrMissingPenalty = 0;
  const hasPublishedDate = evidence.some((e) => Boolean(e.publishedAt));
  if (!hasPublishedDate) {
    staleOrMissingPenalty = 10;
  }

  // High stakes penalty
  let highStakesPenalty = 0;
  const isHighStakes = HIGH_STAKES_REGEX.test(`${topic} ${industry}`);
  if (isHighStakes && (unsupportedCount > 0 || coverageRatio < 0.9)) {
    highStakesPenalty = 15;
  }

  const penaltyTotal = Math.min(rawScore, unsupportedPenalty + contradictionPenalty + staleOrMissingPenalty + highStakesPenalty);
  const calibratedScore = Math.max(0, rawScore - penaltyTotal);

  return {
    rawScore,
    penaltyTotal,
    penalties: {
      unsupportedClaims: unsupportedPenalty,
      contradictions: contradictionPenalty,
      staleOrMissingDates: staleOrMissingPenalty,
      highStakesTopic: highStakesPenalty,
    },
    calibratedScore,
  };
}
