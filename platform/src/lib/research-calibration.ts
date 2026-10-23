import type { EvidenceRecord } from "./grounded-types";
import { hasPremiseNotFoundInResults } from "./research-premise-presence";

/** @deprecated Use hasPremiseNotFoundInResults; missing retrieval coverage does not prove a premise false. */
export function hasUnsupportedPremise(question: string, evidence: EvidenceRecord[]): boolean {
  return hasPremiseNotFoundInResults(question, evidence);
}
