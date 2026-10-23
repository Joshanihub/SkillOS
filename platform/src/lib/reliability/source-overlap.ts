import type { EvidenceRecord } from "../grounded-types";
import type { ExtractedClaim, SourceMatchHeuristicResult, LexicalMatchBand } from "./types";

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "of", "to", "in", "for",
  "on", "by", "with", "at", "from", "as", "is", "are", "was", "were", "be",
  "been", "being", "have", "has", "had", "do", "does", "did", "this", "that",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function computeOverlap(claimTokens: string[], evidenceTokens: string[]): number {
  if (claimTokens.length === 0 || evidenceTokens.length === 0) return 0;
  const evSet = new Set(evidenceTokens);
  const matched = claimTokens.filter((token) => evSet.has(token));
  return matched.length / claimTokens.length;
}

const NEGATION_WORDS = /\b(not|never|no|neither|nor|failed|rejected|denied|prohibited|cannot|can't)\b/i;

/**
 * Computes lexical overlap between text and retrieved evidence records.
 * The output is a search heuristic, not factual verification.
 */
export function measureSourceOverlap(
  claims: ExtractedClaim[],
  evidence: EvidenceRecord[]
): SourceMatchHeuristicResult[] {
  if (!evidence || evidence.length === 0) {
    return claims.map((claim) => ({
      claimId: claim.id,
      claimText: claim.text,
      matchBand: "no_evidence",
      similarityScore: 0,
      rationale: "No retrieved evidence available to corroborate claim.",
    }));
  }

  const sourceMatches: SourceMatchHeuristicResult[] = [];

  for (const claim of claims) {
    const claimTokens = tokenize(claim.text);
    let bestMatchIndex = -1;
    let bestScore = 0;
    let bestEvidence: EvidenceRecord | null = null;

    for (let i = 0; i < evidence.length; i++) {
      const ev = evidence[i];
      const evTokens = tokenize(`${ev.title} ${ev.snippet}`);
      const score = computeOverlap(claimTokens, evTokens);

      if (score > bestScore) {
        bestScore = score;
        bestMatchIndex = i;
        bestEvidence = ev;
      }
    }

    let matchBand: LexicalMatchBand = "low_overlap";
    let rationale = "Low lexical overlap with retrieved evidence; this does not establish whether the claim is true.";

    if (bestEvidence && bestScore > 0) {
      const claimHasNegation = NEGATION_WORDS.test(claim.text);
      const evHasNegation = NEGATION_WORDS.test(bestEvidence.snippet);

      // A negation mismatch is a review signal, not a factual contradiction verdict.
      if (bestScore >= 0.5 && claimHasNegation !== evHasNegation) {
        matchBand = "polarity_mismatch_candidate";
        rationale = `Possible polarity mismatch with source "${bestEvidence.title}"; manual review is required.`;
      } else if (bestScore >= 0.55) {
        matchBand = "high_overlap";
        rationale = `High lexical overlap with source [${bestMatchIndex}]: "${bestEvidence.title}" (${Math.round(bestScore * 100)}%). This is not factual verification.`;
      } else if (bestScore >= 0.3) {
        matchBand = "partial_overlap";
        rationale = `Partial lexical overlap with source [${bestMatchIndex}]: "${bestEvidence.title}" (${Math.round(bestScore * 100)}%). This is not factual verification.`;
      }
    }

    sourceMatches.push({
      claimId: claim.id,
      claimText: claim.text,
      matchBand,
      matchedEvidenceIndex: bestMatchIndex >= 0 ? bestMatchIndex : undefined,
      evidenceSnippet: bestEvidence?.snippet,
      evidenceUrl: bestEvidence?.url,
      similarityScore: Math.round(bestScore * 100) / 100,
      rationale,
    });
  }

  return sourceMatches;
}
