import { extractClaims } from "./claim-extractor";
import { measureSourceOverlap } from "./source-overlap";
import { findOppositionPatternCandidates } from "./opposition-patterns";
import { measureResponseOverlap } from "./response-overlap";
import { scoreEvidenceConsistencyHeuristic } from "./evidence-consistency-heuristic";
import type { EvidenceConsistencyHeuristicInput, EvidenceConsistencyHeuristicResult } from "./types";

/**
 * Runs deterministic text and source-overlap heuristics. The score is not
 * empirically calibrated and does not verify factual truth or model reliability.
 */
export function computeEvidenceConsistencyHeuristic(input: EvidenceConsistencyHeuristicInput): EvidenceConsistencyHeuristicResult {
  const { text, evidence, topic, industry, alternativeResponses } = input;

  const claims = extractClaims(text);
  const sourceMatches = measureSourceOverlap(claims, evidence);
  const oppositionPatterns = findOppositionPatternCandidates(claims);

  const responseOverlap = alternativeResponses && alternativeResponses.length > 0
    ? measureResponseOverlap(claims, alternativeResponses)
    : undefined;

  const heuristic = scoreEvidenceConsistencyHeuristic({
    claims,
    sourceMatches,
    oppositionPatterns,
    evidence,
    topic,
    industry,
  });

  const heuristicScore = heuristic.heuristicScore;

  let heuristicBand: EvidenceConsistencyHeuristicResult["heuristicBand"] = "critical_warning";
  if (heuristicScore >= 80) heuristicBand = "high";
  else if (heuristicScore >= 60) heuristicBand = "medium";
  else if (heuristicScore >= 40) heuristicBand = "low";

  const limitations: string[] = [];

  if (evidence.length === 0) {
    limitations.push("No evidence records were retrieved, so source-overlap checks could not run.");
  }

  const lowOverlapMatches = sourceMatches.filter((match) => match.matchBand === "low_overlap" || match.matchBand === "no_evidence");
  if (lowOverlapMatches.length > 0) {
    limitations.push(
      `${lowOverlapMatches.length} extracted sentence${
        lowOverlapMatches.length === 1 ? " has" : "s have"
      } low lexical overlap with retrieved sources. This does not establish truth or falsity.`
    );
  }

  const possiblePolarityMismatches = sourceMatches.filter((match) => match.matchBand === "polarity_mismatch_candidate");
  if (possiblePolarityMismatches.length > 0) {
    limitations.push(
      `${possiblePolarityMismatches.length} possible polarity mismatch${
        possiblePolarityMismatches.length === 1 ? "" : "es"
      } require manual review; lexical comparison cannot establish contradiction.`
    );
  }

  if (oppositionPatterns.hasCandidates) {
    limitations.push(
      `Found ${oppositionPatterns.candidates.length} possible opposing-word pattern${
        oppositionPatterns.candidates.length === 1 ? "" : "s"
      }; scope and meaning require manual review.`
    );
  }

  if (heuristic.penalties.missingPublicationDate > 0) {
    limitations.push("No retrieved source includes a publication timestamp; current applicability cannot be assessed.");
  }

  if (heuristic.penalties.highStakesTopic > 0) {
    limitations.push("High-stakes regulatory/financial/medical domain requires primary source manual verification.");
  }

  if (responseOverlap?.status === "MEASURED" && responseOverlap.lexicalOverlapPercent !== null && responseOverlap.lexicalOverlapPercent < 70) {
    limitations.push(
      `Lexical overlap across supplied responses is low (${responseOverlap.lexicalOverlapPercent}%); this is not an independent-model agreement measure.`
    );
  }

  const requiresCaution =
    heuristicScore < 70 ||
    lowOverlapMatches.length > 0 ||
    possiblePolarityMismatches.length > 0 ||
    oppositionPatterns.hasCandidates ||
    heuristic.penalties.missingPublicationDate > 0 ||
    heuristic.penalties.highStakesTopic > 0;

  return {
    heuristicScore,
    heuristicBand,
    claims,
    sourceMatches,
    oppositionPatterns,
    responseOverlap,
    heuristic,
    limitations,
    requiresCaution,
  };
}
