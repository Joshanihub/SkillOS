import "server-only";

import { TavilyResearchProvider } from "./research";
import { retrieveKenyaCuratedEvidence } from "./kenya-ground-truth";
import type { EvidenceRecord } from "./grounded-types";

/**
 * Retrieve provider-backed and curated primary-source evidence.
 * An empty result stays empty; no sample citations are substituted.
 */
export async function retrieveResearchEvidence(
  question: string,
  industry?: string,
): Promise<EvidenceRecord[]> {
  const query = [question.trim(), industry?.trim()].filter(Boolean).join(" — ");
  if (!query) throw new Error("A research question is required.");

  const curatedKenya = retrieveKenyaCuratedEvidence(question);
  if (curatedKenya.length > 0) {
    if (!process.env.TAVILY_API_KEY) {
      return curatedKenya;
    }
    try {
      const webEvidence = await new TavilyResearchProvider().search(query);
      const seenUrls = new Set(curatedKenya.map((item) => item.url));
      const merged = [
        ...curatedKenya,
        ...webEvidence.filter((item) => !seenUrls.has(item.url)),
      ];
      return merged.slice(0, 6);
    } catch {
      return curatedKenya;
    }
  }

  return new TavilyResearchProvider().search(query);
}
