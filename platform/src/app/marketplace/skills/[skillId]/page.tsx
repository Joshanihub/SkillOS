import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSkill } from "@/lib/skill-reader";
import { getMarketplaceCollectionHref, getMarketplaceUpdateHref } from "@/lib/marketplace-update-links";

export const dynamic = "force-dynamic";

/** Resolve legacy marketplace skill links that used the database ID. */
export default async function LegacyMarketplaceSkillPage(props: { params: Promise<{ skillId: string }> }) {
  const { skillId } = await props.params;
  const skill = await prisma.skill.findFirst({
    where: { OR: [{ id: skillId }, { skillName: skillId }] },
    select: { skillName: true },
  });
  const registrySkill = skill ? null : await getSkill(skillId);
  const targetSkillName = skill?.skillName ?? registrySkill?.skillName;

  redirect(targetSkillName
    ? getMarketplaceUpdateHref("skill", targetSkillName)
    : getMarketplaceCollectionHref("skill"));
}
