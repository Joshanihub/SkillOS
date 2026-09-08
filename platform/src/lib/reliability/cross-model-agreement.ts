import type { CrossModelAgreementResult, ExtractedClaim } from "./types";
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
 * Compares primary claims against alternative model synthesis responses to measure cross-model consensus.
 */
export function evaluateCrossModelAgreement(
  primaryClaims: ExtractedClaim[],
  alternativeResponses: string[]
): CrossModelAgreementResult {
  if (!alternativeResponses || alternativeResponses.length === 0 || primaryClaims.length === 0) {
    return {
      agreementScore: 100,
      consensusClaims: primaryClaims.map((c) => c.text),
      divergentClaims: [],
    };
  }

  const altClaimsSets = alternativeResponses.map((resp) => {
    const claims = extractClaims(resp);
    return claims.map((c) => ({ text: c.text, tokens: tokenize(c.text) }));
  });

  const consensusClaims: string[] = [];
  const divergentClaims: Array<{ claim: string; divergenceExplanation: string }> = [];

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
      consensusClaims.push(claim.text);
    } else {
      divergentClaims.push({
        claim: claim.text,
        divergenceExplanation: "Claim was not corroborated across all independent alternative model responses.",
      });
    }
  }

  const agreementScore = Math.round((consensusClaims.length / primaryClaims.length) * 100);

  return {
    agreementScore,
    consensusClaims,
    divergentClaims,
  };
}
