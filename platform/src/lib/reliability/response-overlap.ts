import type { ResponseOverlapResult, ExtractedClaim } from "./types";
import { extractClaims } from "./claim-extractor";

function tokenize(text: string): Set<string> {
  const words = text.toLowerCase().replace(/[^\w\s]/g, " ").split(/\s+/).filter((w) => w.length > 3);
  return new Set(words);
}

function computeSimilarity(tokensA: Set<string>, tokensB: Set<string>): number {
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection++;
  }
  return intersection / Math.min(tokensA.size, tokensB.size);
}

/**
 * Compares lexical overlap with caller-supplied alternative responses. The caller
 * must establish model identity and independence; this function cannot do so.
 */
export function measureResponseOverlap(
  primaryClaims: ExtractedClaim[],
  alternativeResponses: string[]
): ResponseOverlapResult {
  if (!alternativeResponses || alternativeResponses.length === 0 || primaryClaims.length === 0) {
    return {
      status: "NOT_MEASURED",
      lexicalOverlapPercent: null,
      overlappingClaims: [],
      claimsWithoutOverlap: primaryClaims.map((claim) => ({ claim: claim.text, explanation: "No alternative response was provided, so agreement was not measured." })),
    };
  }

  const altClaimsSets = alternativeResponses.map((resp) => {
    const claims = extractClaims(resp);
    return claims.map((c) => ({ text: c.text, tokens: tokenize(c.text) }));
  });

  const overlappingClaims: string[] = [];
  const claimsWithoutOverlap: Array<{ claim: string; explanation: string }> = [];

  for (const claim of primaryClaims) {
    const claimTokens = tokenize(claim.text);
    let matchedInAllAlts = true;

    for (let altIdx = 0; altIdx < altClaimsSets.length; altIdx++) {
      const altSet = altClaimsSets[altIdx];
      const hasMatch = altSet.some((alt) => computeSimilarity(claimTokens, alt.tokens) >= 0.45);
      if (!hasMatch) {
        matchedInAllAlts = false;
        break;
      }
    }

    if (matchedInAllAlts) {
      overlappingClaims.push(claim.text);
    } else {
      claimsWithoutOverlap.push({
        claim: claim.text,
        explanation: "No sentence-level lexical match was found in every supplied alternative response. This is not an independence or correctness check.",
      });
    }
  }

  const lexicalOverlapPercent = Math.round((overlappingClaims.length / primaryClaims.length) * 100);

  return {
    status: "MEASURED",
    lexicalOverlapPercent,
    overlappingClaims,
    claimsWithoutOverlap,
  };
}
