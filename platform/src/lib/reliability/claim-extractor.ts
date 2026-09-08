import type { ClaimCategory, ExtractedClaim } from "./types";

const CONVERSATIONAL_FILLER = /^(sure[,!]|here is|here are|in conclusion|to summarize|as an ai|note that|it is worth noting that|certainly)/i;
const STATISTICAL_REGEX = /\b(\d+(?:\.\d+)?%?|\$\d+(?:\.\d+)?|\b(?:first|second|third|\d+(?:st|nd|rd|th))\b|\b(?:increased|decreased|grew|fell|dropped|totaling)\b)/i;
const PRESCRIPTIVE_REGEX = /\b(must|shall|required|requires|mandatory|prohibited|forbidden|illegal|strictly|never)\b/i;
const INFERENTIAL_REGEX = /\b(likely|probable|probably|suggests|indicates|implies|may mean|could indicate|seems to)\b/i;

/**
 * Deterministically extracts atomic verifiable claims from synthesized text.
 */
export function extractClaims(text: string): ExtractedClaim[] {
  if (!text || typeof text !== "string") {
    return [];
  }

  // Split into sentence-level candidate chunks
  const rawSentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8 && !CONVERSATIONAL_FILLER.test(s));

  const claims: ExtractedClaim[] = [];
  let claimIndex = 1;

  for (const sentence of rawSentences) {
    // Determine category
    let category: ClaimCategory = "factual";
    if (PRESCRIPTIVE_REGEX.test(sentence)) {
      category = "prescriptive";
    } else if (STATISTICAL_REGEX.test(sentence)) {
      category = "statistical";
    } else if (INFERENTIAL_REGEX.test(sentence)) {
      category = "inferential";
    }

    // Determine initial extraction confidence based on specificity
    let confidence = 0.85;
    if (category === "statistical") confidence = 0.95;
    if (category === "inferential") confidence = 0.70;

    claims.push({
      id: `claim-${claimIndex++}`,
      text: sentence,
      category,
      confidence,
    });
  }

  return claims;
}
