export const VERTICAL_SKILL_KEYWORDS = {
  "software-engineering": [
    "software engineering", "backend engineering", "data architecture", "design systems",
    "devops", "javascript frameworks", "systems & architecture", "user interface",
    "engineering leadership", "ai engineering", "artificial intelligence",
  ],
  healthcare: ["healthcare & life sciences"],
  fintech: ["financial technology & compliance", "finance & investment", "finance & corporate diligence"],
  legal: ["legal & compliance"],
  cybersecurity: ["security & compliance"],
  education: ["education & edtech"],
  government: ["government & public sector"],
  manufacturing: ["manufacturing & industrial systems"],
  agriculture: ["agriculture & food systems"],
  logistics: ["logistics & supply chain"],
  energy: ["energy, power systems & utilities"],
  media: ["media & entertainment"],
  retail: ["retail & e-commerce"],
  research: ["data science & analytics", "logic & verification"],
  "real-estate": ["real estate & property systems"],
} as const satisfies Record<string, readonly string[]>;

export type VerticalSlug = keyof typeof VERTICAL_SKILL_KEYWORDS;

interface SkillVerticalFields {
  domain: string;
  skillName: string;
  vertical: string | null;
  tags: readonly string[];
}

/** Match a registry entry to a browse vertical using declared metadata and stable domain taxonomy. */
export function matchesSkillVertical(skill: SkillVerticalFields, slug: string): boolean {
  if (!(slug in VERTICAL_SKILL_KEYWORDS)) return false;
  const verticalSlug = slug as VerticalSlug;
  const normalizedSlug = verticalSlug.replace(/-/g, " ").toLowerCase();
  const metadataValues = [skill.domain, skill.skillName, skill.vertical ?? "", ...skill.tags]
    .map((value) => value.trim().toLowerCase().replace(/[_-]+/g, " "))
    .filter(Boolean);
  const keywords: readonly string[] = VERTICAL_SKILL_KEYWORDS[verticalSlug];

  return metadataValues.some((value) =>
    value.includes(normalizedSlug) || keywords.some((keyword) => value.includes(keyword)),
  );
}
