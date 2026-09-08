import type { EvidenceRecord } from "../grounded-types";

export type ClaimCategory = "factual" | "statistical" | "inferential" | "prescriptive";

export interface ExtractedClaim {
  id: string;
  text: string;
  category: ClaimCategory;
  confidence: number;
  offset?: { start: number; end: number };
}

export type VerificationVerdict = "supported" | "partially_supported" | "unsupported" | "contradicted";

export interface SourceVerification {
  claimId: string;
  claimText: string;
  verdict: VerificationVerdict;
  matchedEvidenceIndex?: number;
  evidenceSnippet?: string;
  evidenceUrl?: string;
  similarityScore: number;
  rationale: string;
}

export interface ContradictionPair {
  claimA: string;
  claimB: string;
  severity: "high" | "medium" | "low";
  explanation: string;
}

export interface ContradictionResult {
  hasContradiction: boolean;
  pairs: ContradictionPair[];
}

export interface CrossModelAgreementResult {
  agreementScore: number;
  consensusClaims: string[];
  divergentClaims: Array<{ claim: string; divergenceExplanation: string }>;
}

export interface CalibrationPenalties {
  unsupportedClaims: number;
  contradictions: number;
  staleOrMissingDates: number;
  highStakesTopic: number;
}

export interface ConfidenceCalibration {
  rawScore: number;
  penaltyTotal: number;
  penalties: CalibrationPenalties;
  calibratedScore: number;
}

export interface TrustScoreResult {
  trustScore: number;
  confidenceLevel: "high" | "medium" | "low" | "critical_warning";
  claims: ExtractedClaim[];
  verifications: SourceVerification[];
  contradictions: ContradictionResult;
  crossModelAgreement?: CrossModelAgreementResult;
  calibration: ConfidenceCalibration;
  limitations: string[];
  requiresCaution: boolean;
}

export interface ReliabilityPipelineInput {
  text: string;
  evidence: EvidenceRecord[];
  topic?: string;
  industry?: string;
  alternativeResponses?: string[];
}
