import { prisma } from "./prisma";
import { loadVerifiedSkillArtifact } from "./skill-reader";
import {
  resolveSkillActivation,
  resolveSkillActivationCatalog,
  resolveSkillActivationSequence,
} from "./skill-activation-eligibility";

const platformSkillActivationDependencies = {
  findDatabaseRecords: (skillNameAliases: string[]) => prisma.skill.findMany({
    where: { skillName: { in: skillNameAliases, mode: "insensitive" } },
    select: { skillName: true, featureFlag: true, status: true, accessLevel: true },
  }),
  loadVerifiedArtifact: loadVerifiedSkillArtifact,
};

export function resolvePlatformSkillActivation(requestedSkillName: unknown) {
  return resolveSkillActivation(requestedSkillName, platformSkillActivationDependencies);
}

export function resolvePlatformSkillActivationSequence(requestedSkillNames: readonly string[]) {
  return resolveSkillActivationSequence(requestedSkillNames, platformSkillActivationDependencies);
}

export function resolvePlatformSkillActivationCatalog(requestedSkillNames: readonly string[]) {
  return resolveSkillActivationCatalog(requestedSkillNames, platformSkillActivationDependencies);
}
