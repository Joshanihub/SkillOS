export type PublicSkillCatalogStatus = "available" | "empty" | "unavailable";

const MINIMUM_PUBLIC_SKILL_COUNT = 1;

/** Classifies the database-backed catalog available to free, anonymous callers. */
export function classifyPublicSkillCatalogCount(count: number | null): PublicSkillCatalogStatus {
  if (count === null || !Number.isSafeInteger(count) || count < 0) return "unavailable";
  return count >= MINIMUM_PUBLIC_SKILL_COUNT ? "available" : "empty";
}

/** A successful query with no rows is an empty data state, not an infrastructure outage. */
export function isPublicSkillCatalogProbeDegraded(status: PublicSkillCatalogStatus): boolean {
  return status === "unavailable";
}
