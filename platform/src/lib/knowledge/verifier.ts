import type { KnowledgeItem } from "./types";

function extractKeyTerms(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);
  return new Set(words);
}

function computeTermOverlap(termsA: Set<string>, termsB: Set<string>): number {
  if (termsA.size === 0 || termsB.size === 0) return 0;
  let matches = 0;
  for (const term of termsA) {
    if (termsB.has(term)) matches++;
  }
  return matches / Math.min(termsA.size, termsB.size);
}

export interface VerificationOutcome {
  verified: boolean;
  corroboratingSource?: KnowledgeItem;
  overlapScore: number;
}

export class KnowledgeVerifier {
  /**
   * Validates whether a primary knowledge item is independently corroborated by a distinct secondary source.
   */
  public verify(primaryItem: KnowledgeItem, candidateItems: KnowledgeItem[]): VerificationOutcome {
    const primaryTerms = extractKeyTerms(`${primaryItem.title} ${primaryItem.content}`);
    let bestOverlap = 0;
    let bestMatch: KnowledgeItem | undefined;

    for (const item of candidateItems) {
      // Must be from an independent source
      if (item.id === primaryItem.id || item.sourceId === primaryItem.sourceId) {
        continue;
      }

      const itemTerms = extractKeyTerms(`${item.title} ${item.content}`);
      const overlap = computeTermOverlap(primaryTerms, itemTerms);

      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestMatch = item;
      }
    }

    // Corroboration requires >= 35% term overlap from an independent source
    const verified = bestOverlap >= 0.35;

    return {
      verified,
      corroboratingSource: verified ? bestMatch : undefined,
      overlapScore: Math.round(bestOverlap * 100) / 100,
    };
  }
}

export const knowledgeVerifier = new KnowledgeVerifier();
