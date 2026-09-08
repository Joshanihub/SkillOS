import { extractClaims } from "./claim-extractor";
import { checkSources } from "./source-checker";
import { detectContradictions } from "./contradiction-detector";
import { evaluateCrossModelAgreement } from "./cross-model-agreement";
import { calibrateConfidence } from "./confidence-calibrator";
import type { ReliabilityPipelineInput, TrustScoreResult } from "./types";

/**
 * Executes the full hallucination defense reliability pipeline, generating a verified trust score
 * and actionable diagnostic telemetry.
 */
export function computeTrustScore(input: ReliabilityPipelineInput): TrustScoreResult {
  const { text, evidence, topic, industry, alternativeResponses } = input;

  const claims = extractClaims(text);
  const verifications = checkSources(claims, evidence);
  const contradictions = detectContradictions(claims);

  const crossModelAgreement = alternativeResponses && alternativeResponses.length > 0
    ? evaluateCrossModelAgreement(claims, alternativeResponses)
    : undefined;

  const calibration = calibrateConfidence({
    claims,
    verifications,
    contradictions,
    evidence,
    topic,
    industry,
  });

  const trustScore = calibration.calibratedScore;

  let confidenceLevel: TrustScoreResult["confidenceLevel"] = "critical_warning";
  if (trustScore >= 80) confidenceLevel = "high";
  else if (trustScore >= 60) confidenceLevel = "medium";
  else if (trustScore >= 40) confidenceLevel = "low";

  const limitations: string[] = [];

  if (evidence.length === 0) {
    limitations.push("No evidence records were retrieved; claims cannot be corroborated.");
  }

  const unsupportedVerifications = verifications.filter((v) => v.verdict === "unsupported");
  if (unsupportedVerifications.length > 0) {
    limitations.push(
      `${unsupportedVerifications.length} extracted claim${
        unsupportedVerifications.length === 1 ? " is" : "s are"
      } uncorroborated by retrieved sources.`
    );
  }

  const contradictedVerifications = verifications.filter((v) => v.verdict === "contradicted");
  if (contradictedVerifications.length > 0) {
    limitations.push(
      `${contradictedVerifications.length} claim${
        contradictedVerifications.length === 1 ? "" : "s"
      } contradicted by retrieved evidence source polarity.`
    );
  }

  if (contradictions.hasContradiction) {
    limitations.push(
      `Detected ${contradictions.pairs.length} internal contradiction${
        contradictions.pairs.length === 1 ? "" : "s"
      } between generated propositions.`
    );
  }

  if (calibration.penalties.staleOrMissingDates > 0) {
    limitations.push("Retrieved sources lack publication timestamps; currency could not be guaranteed.");
  }

  if (calibration.penalties.highStakesTopic > 0) {
    limitations.push("High-stakes regulatory/financial/medical domain requires primary source manual verification.");
  }

  if (crossModelAgreement && crossModelAgreement.agreementScore < 70) {
    limitations.push(
      `Independent model agreement is low (${crossModelAgreement.agreementScore}%); synthesis shows divergence.`
    );
  }

  const requiresCaution =
    trustScore < 70 ||
    unsupportedVerifications.length > 0 ||
    contradictedVerifications.length > 0 ||
    contradictions.hasContradiction ||
    calibration.penalties.highStakesTopic > 0;

  return {
    trustScore,
    confidenceLevel,
    claims,
    verifications,
    contradictions,
    crossModelAgreement,
    calibration,
    limitations,
    requiresCaution,
  };
}
