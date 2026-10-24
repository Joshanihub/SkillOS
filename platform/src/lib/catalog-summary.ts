import type { SkillMeta } from "./skill-reader";

export interface SkillCatalogSummary {
  skillCount: number;
  tierCount: number;
  description: string;
}

/**
 * Builds dashboard copy from the registry read that actually completed.
 * An empty or unavailable registry must never be presented as a populated
 * catalog with a remembered count.
 */
export function summarizeSkillCatalog(skills: ReadonlyArray<Pick<SkillMeta, "tier">>): SkillCatalogSummary {
  const skillCount = skills.length;
  const tierCount = new Set(skills.map((skill) => skill.tier)).size;

  return {
    skillCount,
    tierCount,
    description: skillCount === 0
      ? "No published registry definitions are currently available."
      : `Search and filter ${skillCount} registry definitions across ${tierCount} available tiers.`,
  };
}
