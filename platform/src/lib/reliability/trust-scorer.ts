import type { EvidenceConsistencyHeuristicInput } from "./types";
import { computeEvidenceConsistencyHeuristic } from "./evidence-consistency";
import { checkSources } from "./source-checker";
import { detectContradictions } from "./contradiction-detector";
import { evaluateCrossModelAgreement } from "./cross-model-agreement";
import { calibrateConfidence } from "./confidence-calibrator";

export interface ReliabilityPipelineInput extends EvidenceConsistencyHeuristicInput {}

export interface TrustScoreResult {
  /** Null until an empirical, held-out confidence calibration has been evaluated. */
  trustScore: null;
  confidenceLevel: "not_calibrated";
  claims: ReturnType<typeof computeEvidenceConsistencyHeuristic>["claims"];
  verifications: ReturnType<typeof checkSources>;
  contradictions: ReturnType<typeof detectContradictions>;
  crossModelAgreement?: ReturnType<typeof evaluateCrossModelAgreement>;
  calibration: ReturnType<typeof calibrateConfidence>;
  limitations: string[];
  requiresCaution: true;
  heuristicScore: number;
}

/**
 * Backwards-compatible pipeline name. Its legacy `trustScore` is withheld;
 * the measurable lexical heuristic remains available as `heuristicScore`.
 */
export function computeTrustScore(input: ReliabilityPipelineInput): TrustScoreResult {
  const assessment = computeEvidenceConsistencyHeuristic(input);
  const verifications = checkSources(assessment.claims, input.evidence);
  const contradictions = detectContradictions(assessment.claims);
  const crossModelAgreement = input.alternativeResponses
    ? evaluateCrossModelAgreement(assessment.claims, input.alternativeResponses)
    : undefined;
  const calibration = calibrateConfidence({
    claims: assessment.claims,
    verifications,
    contradictions,
    evidence: input.evidence,
    topic: input.topic,
    industry: input.industry,
  });

  return {
    trustScore: null,
    confidenceLevel: "not_calibrated",
    claims: assessment.claims,
    verifications,
    contradictions,
    ...(crossModelAgreement ? { crossModelAgreement } : {}),
    calibration,
    limitations: [
      ...assessment.limitations,
      "No empirically calibrated trust score is available; heuristic overlap is not a probability or correctness measure.",
    ],
    requiresCaution: true,
    heuristicScore: assessment.heuristicScore,
  };
}
