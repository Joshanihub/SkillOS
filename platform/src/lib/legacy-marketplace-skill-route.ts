import { prisma } from "@/lib/prisma";
import { getSkill } from "@/lib/skill-reader";
import { getMarketplaceCollectionHref, getMarketplaceUpdateHref } from "@/lib/marketplace-update-links";

export const LEGACY_MARKETPLACE_SKILL_REF_MAX_LENGTH = 180;

export interface LegacyMarketplaceSkillRouteDependencies {
  findDatabaseSkillName: (skillRef: string) => Promise<string | null>;
  findRegistrySkillName: (skillRef: string) => Promise<string | null>;
}

export function createLegacyMarketplaceSkillRouteResolver(
  dependencies: LegacyMarketplaceSkillRouteDependencies,
): (skillRef: string) => Promise<string> {
  return async (rawSkillRef) => {
    const skillRef = rawSkillRef.trim();
    if (!skillRef || skillRef.length > LEGACY_MARKETPLACE_SKILL_REF_MAX_LENGTH) {
      return getMarketplaceCollectionHref("skill");
    }

    const databaseSkillName = await dependencies.findDatabaseSkillName(skillRef);
    const skillName = databaseSkillName ?? await dependencies.findRegistrySkillName(skillRef);
    return skillName
      ? getMarketplaceUpdateHref("skill", skillName)
      : getMarketplaceCollectionHref("skill");
  };
}

export const resolveLegacyMarketplaceSkillRoute = createLegacyMarketplaceSkillRouteResolver({
  findDatabaseSkillName: async (skillRef) => {
    const normalized = skillRef.replace(/-/g, "_");
    const hyphenated = skillRef.replace(/_/g, "-");
    const skill = await prisma.skill.findFirst({
      where: {
        featureFlag: true,
        status: { not: "deprecated" },
        OR: [
          { id: skillRef },
          { skillName: skillRef },
          { skillName: normalized },
          { skillName: hyphenated },
        ],
      },
      select: { skillName: true },
    });
    return skill?.skillName ?? null;
  },
  findRegistrySkillName: async (skillRef) => (await getSkill(skillRef))?.skillName ?? null,
});
