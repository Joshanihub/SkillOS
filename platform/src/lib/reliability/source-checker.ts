import type { EvidenceRecord } from "../grounded-types";
import type { ExtractedClaim, SourceVerification, VerificationVerdict } from "./types";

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
 * Deterministically checks extracted claims against retrieved evidence records.
 */
export function checkSources(
  claims: ExtractedClaim[],
  evidence: EvidenceRecord[]
): SourceVerification[] {
  if (!evidence || evidence.length === 0) {
    return claims.map((claim) => ({
      claimId: claim.id,
      claimText: claim.text,
      verdict: "unsupported",
      similarityScore: 0,
      rationale: "No retrieved evidence available to corroborate claim.",
    }));
  }

  const verifications: SourceVerification[] = [];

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

    let verdict: VerificationVerdict = "unsupported";
    let rationale = "Claim has insufficient token overlap with retrieved evidence.";

    if (bestEvidence && bestScore > 0) {
      const claimHasNegation = NEGATION_WORDS.test(claim.text);
      const evHasNegation = NEGATION_WORDS.test(bestEvidence.snippet);

      // Simple polarity check: if one negates and the other does not with high term overlap
      if (bestScore >= 0.5 && claimHasNegation !== evHasNegation) {
        verdict = "contradicted";
        rationale = `Potential contradiction detected: polarity mismatch between claim and evidence source "${bestEvidence.title}".`;
      } else if (bestScore >= 0.55) {
        verdict = "supported";
        rationale = `Strongly supported by evidence source [${bestMatchIndex}]: "${bestEvidence.title}" (overlap: ${Math.round(bestScore * 100)}%).`;
      } else if (bestScore >= 0.3) {
        verdict = "partially_supported";
        rationale = `Partially supported by evidence source [${bestMatchIndex}]: "${bestEvidence.title}" (overlap: ${Math.round(bestScore * 100)}%).`;
      }
    }

    verifications.push({
      claimId: claim.id,
      claimText: claim.text,
      verdict,
      matchedEvidenceIndex: bestMatchIndex >= 0 ? bestMatchIndex : undefined,
      evidenceSnippet: bestEvidence?.snippet,
      evidenceUrl: bestEvidence?.url,
      similarityScore: Math.round(bestScore * 100) / 100,
      rationale,
    });
  }

  return verifications;
}
