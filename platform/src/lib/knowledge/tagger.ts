import type { EvidenceState, KnowledgeItem, TaggedEvidence } from "./types";
import { KnowledgeVerifier, knowledgeVerifier } from "./verifier";

const INFERENCE_INDICATORS = /\b(likely|probable|probably|suggests|indicates|implies|inferred|extrapolated|therefore|estimated)\b/i;
const KNOWN_COMMON_KNOWLEDGE = /\b(is defined as|fundamental|axiom|standard definition|principles of|mathematically|by definition)\b/i;

function extractTerms(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);
  return new Set(words);
}

function computeOverlap(termsA: Set<string>, termsB: Set<string>): number {
  if (termsA.size === 0 || termsB.size === 0) return 0;
  let matches = 0;
  for (const term of termsA) {
    if (termsB.has(term)) matches++;
  }
  return matches / termsA.size;
}

export class EvidenceStateTagger {
  constructor(private verifier: KnowledgeVerifier = knowledgeVerifier) {}

  /**
   * Tags individual propositions with one of the 5 canonical evidence states:
   * KNOWN, RETRIEVED, VERIFIED, INFERRED, UNKNOWN.
   */
  public tagClaims(claims: string[], items: KnowledgeItem[]): TaggedEvidence[] {
    const tagged: TaggedEvidence[] = [];

    for (const claim of claims) {
      const claimTerms = extractTerms(claim);
      let bestItem: KnowledgeItem | undefined;
      let bestScore = 0;

      for (const item of items) {
        const itemTerms = extractTerms(`${item.title} ${item.content}`);
        const score = computeOverlap(claimTerms, itemTerms);
        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }

      // Case 1: Grounded in a retrieved item
      if (bestItem && bestScore >= 0.35) {
        const verification = this.verifier.verify(bestItem, items);

        if (verification.verified && verification.corroboratingSource) {
          tagged.push({
            claimText: claim,
            state: "VERIFIED" as EvidenceState,
            confidence: 95,
            primarySource: bestItem,
            verificationSource: verification.corroboratingSource,
            rationale: `Retrieved from [${bestItem.sourceType}] and independently confirmed by [${verification.corroboratingSource.sourceType}].`,
          });
        } else {
          tagged.push({
            claimText: claim,
            state: "RETRIEVED" as EvidenceState,
            confidence: 80,
            primarySource: bestItem,
            rationale: `Retrieved from authoritative source [${bestItem.sourceType}]. No second corroborating source located.`,
          });
        }
        continue;
      }

      // Case 2: Inferred proposition
      if (INFERENCE_INDICATORS.test(claim)) {
        tagged.push({
          claimText: claim,
          state: "INFERRED" as EvidenceState,
          confidence: 60,
          rationale: "Claim represents logical deduction or probabilistic inference; caution advised.",
        });
        continue;
      }

      // Case 3: Universal known factual baseline
      if (KNOWN_COMMON_KNOWLEDGE.test(claim)) {
        tagged.push({
          claimText: claim,
          state: "KNOWN" as EvidenceState,
          confidence: 75,
          rationale: "General domain knowledge principle; does not require dynamic live retrieval.",
        });
        continue;
      }

      // Case 4: Unknown / uncorroborated
      tagged.push({
        claimText: claim,
        state: "UNKNOWN" as EvidenceState,
        confidence: 20,
        rationale: "Information was not found in any accessible authoritative knowledge source.",
      });
    }

    return tagged;
  }
}

export const evidenceStateTagger = new EvidenceStateTagger();
