/**
 * Shared SkillMeta types — leaf module with zero internal imports.
 *
 * Extracted from lib/skill-reader.ts to break the circular dependency:
 *   skill-reader.ts → embedded-catalog-replica.ts (runtime import)
 *   embedded-catalog-replica.ts → skill-reader.ts (SkillMeta type)
 *
 * Both files now import from this leaf; neither needs to import the other
 * for types, which allows Turbopack/Next.js to bundle both without a cycle.
 */

export type AccessLevel = "ordinary" | "premium" | "enterprise_only";
export type SkillStatus = "stable" | "experimental" | "deprecated" | "draft";
export type TemperatureMode = "precise" | "balanced" | "creative";

export interface SkillMeta {
  skillName: string;
  slug: string;
  displayName: string;
  version: string;
  tier: number;
  domain: string;
  subdomain: string | null;
  status: SkillStatus;
  accessLevel: AccessLevel;
  temperatureMode: TemperatureMode;
  vertical: string | null;
  tags: string[];
  languages?: string[];
  platforms: string[]; // models this skill has been validated against
  license: string;
  filePath: string;    // relative path to .md file, safe to display publicly
  content: string;    // markdown body, excluding frontmatter
  description: string;    // first substantive paragraph from body
  activationCount: number; // injected from DB by callers; 0 here
}
