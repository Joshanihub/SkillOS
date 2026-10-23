import type { EvidenceRecord } from "../grounded-types";
import type {
  EvidenceConsistencyHeuristic,
  ExtractedClaim,
  OppositionPatternResult,
  SourceMatchHeuristicResult,
} from "./types";
import type { SourceVerification } from "./source-checker";
import type { ContradictionResult } from "./contradiction-detector";
import { scoreEvidenceConsistencyHeuristic } from "./evidence-consistency-heuristic";

export interface CalibratorInput {
  claims: ExtractedClaim[];
  verifications: SourceVerification[];
  contradictions: ContradictionResult;
  evidence: EvidenceRecord[];
  topic?: string;
  industry?: string;
}

export interface ConfidenceCalibration extends EvidenceConsistencyHeuristic {
  /** Always null until a separately held-out, labeled calibration set is evaluated. */
  calibratedScore: null;
  calibrationStatus: "NOT_EMPIRICALLY_CALIBRATED";
}

/**
 * Compatibility implementation of the former penalty-based calibrator.
 * It computes an explicitly named evidence-consistency heuristic and never
 * presents that heuristic as calibrated confidence.
 */
export function calibrateConfidence(input: CalibratorInput): ConfidenceCalibration {
  const sourceMatches: SourceMatchHeuristicResult[] = input.verifications.map((verification) => ({
    claimId: verification.claimId,
    claimText: verification.claimText,
    matchBand: verification.verdict === "partially_supported" || verification.verdict === "supported"
      ? "partial_overlap"
      : verification.verdict === "contradicted"
        ? "polarity_mismatch_candidate"
        : input.evidence.length === 0 ? "no_evidence" : "low_overlap",
    ...(verification.matchedEvidenceIndex === undefined ? {} : { matchedEvidenceIndex: verification.matchedEvidenceIndex }),
    ...(verification.evidenceSnippet === undefined ? {} : { evidenceSnippet: verification.evidenceSnippet }),
    ...(verification.evidenceUrl === undefined ? {} : { evidenceUrl: verification.evidenceUrl }),
    similarityScore: verification.similarityScore,
    rationale: verification.rationale,
  }));
  const oppositionPatterns: OppositionPatternResult = {
    hasCandidates: input.contradictions.candidates.length > 0,
    candidates: input.contradictions.candidates,
  };
  const heuristic = scoreEvidenceConsistencyHeuristic({
    claims: input.claims,
    sourceMatches,
    oppositionPatterns,
    evidence: input.evidence,
    topic: input.topic,
    industry: input.industry,
  });
  return {
    ...heuristic,
    calibratedScore: null,
    calibrationStatus: "NOT_EMPIRICALLY_CALIBRATED",
  };
}
