export interface PublicSkillCatalogEntry {
  slug: string;
  name: string;
  tier: number;
  vertical: string;
}

const MIN_SKILL_TIER = 0;
const MAX_SKILL_TIER = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }

  return null;
}

/**
 * Normalize the anonymous GET /api/skills response for public catalog UI.
 * Throws on malformed payloads so a partial or invalid catalog is not shown as complete.
 */
export function parsePublicSkillCatalogResponse(payload: unknown): PublicSkillCatalogEntry[] {
  if (!Array.isArray(payload)) {
    throw new Error("The public skill catalog response must be an array.");
  }

  return payload.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new Error(`The public skill catalog entry at index ${index} is invalid.`);
    }

    const slug = firstNonEmptyString(entry.slug, entry.skillName);
    const name = firstNonEmptyString(entry.name, entry.displayName, slug);
    const tier = entry.tier;
    const vertical = firstNonEmptyString(entry.vertical, entry.domain) ?? "Cross-vertical";

    if (!slug || !name) {
      throw new Error(`The public skill catalog entry at index ${index} is missing its name or slug.`);
    }

    if (
      typeof tier !== "number"
      || !Number.isInteger(tier)
      || tier < MIN_SKILL_TIER
      || tier > MAX_SKILL_TIER
    ) {
      throw new Error(`The public skill catalog entry at index ${index} has an invalid tier.`);
    }

    return { slug, name, tier, vertical };
  });
}
