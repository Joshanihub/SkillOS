import "server-only";

import { TavilyResearchProvider } from "./research";
import type { EvidenceRecord } from "./grounded-types";

/** Retrieve provider-backed evidence. An empty result stays empty; no sample citations are substituted. */
export async function retrieveResearchEvidence(
  question: string,
  industry?: string,
): Promise<EvidenceRecord[]> {
  const query = [question.trim(), industry?.trim()].filter(Boolean).join(" — ");
  if (!query) throw new Error("A research question is required.");
  return new TavilyResearchProvider().search(query);
}
