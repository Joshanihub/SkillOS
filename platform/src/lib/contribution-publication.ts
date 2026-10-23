import { createHash } from "node:crypto";
import type { Contribution, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getAllSkills, invalidateSkillCache, loadVerifiedSkillArtifact, type SkillArtifact } from "./skill-reader";
import { validateSdsArtifact } from "./sds-artifact-validation";

export type ContributionReviewAction = "approve" | "reject" | "changes_requested" | "publish";
export type ContributionPublicationStatus =
  | "published"
  | "already_published"
  | "source_release_required"
  | "source_release_verified"
  | "not_applicable";

export interface ContributionReviewResult {
  contributionId: string;
  skillName: string;
  status: "approved" | "rejected" | "changes_requested";
  reviewApplied: boolean;
  publicationStatus: ContributionPublicationStatus;
  skillId: string | null;
  artifactSha256: string | null;
}

export interface ContributionReviewInput {
  contributionId: string;
  reviewerId: string;
  action: ContributionReviewAction;
  reviewNotes?: string;
  expectedMetadata?: {
    displayName: string;
    domain: string;
    tier: number;
    version: string;
  };
}

export class ContributionReviewError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "ContributionReviewError";
  }
}

export interface ContributionArtifact {
  id: string;
  type: string;
  status: string;
  skillName: string;
  sourceContent: string | null;
  artifactSha256: string | null;
  skillId: string | null;
  prUrl: string | null;
}

interface PublicationPlan {
  status: ContributionPublicationStatus;
  metadata: NonNullable<ReturnType<typeof validateSdsArtifact>["metadata"]> | null;
  sourceContent: string | null;
  artifactSha256: string | null;
  filePath: string | null;
}

const REVIEW_STATUS: Record<Exclude<ContributionReviewAction, "publish">, "approved" | "rejected" | "changes_requested"> = {
  approve: "approved",
  reject: "rejected",
  changes_requested: "changes_requested",
};

const DB_ONLY_ARTIFACT_DIRECTORY = "mcp-submissions";

function normalizeRegistryIdentifier(skillName: string): string {
  return skillName.trim().toLowerCase().replace(/-/g, "_");
}

function isPackagedSkillPath(filePath: string): boolean {
  return /^(?:\.\.\/)*registry\/tier-[0-4]\//.test(filePath.replace(/\\/g, "/"));
}

function fail(code: string, statusCode: number, message: string): never {
  throw new ContributionReviewError(code, statusCode, message);
}

export function planPublication(
  contribution: ContributionArtifact,
  packagedSkillNames: ReadonlySet<string>,
  existingSkillFilePath: string | null,
  expectedMetadata?: ContributionReviewInput["expectedMetadata"],
): PublicationPlan {
  if (!contribution.sourceContent) {
    if (contribution.type === "studio_submission") {
      fail("SOURCE_ARTIFACT_REQUIRED", 409, "This Studio contribution has no immutable SDS artifact. Ask the contributor to resubmit it before approval.");
    }
    if ((contribution.type === "new_skill" || contribution.type === "skill_update") && contribution.prUrl) {
      return {
        status: "source_release_required",
        metadata: null,
        sourceContent: null,
        artifactSha256: null,
        filePath: null,
      };
    }
    return {
      status: "not_applicable",
      metadata: null,
      sourceContent: null,
      artifactSha256: null,
      filePath: null,
    };
  }

  if (!contribution.artifactSha256) {
    fail("ARTIFACT_DIGEST_MISSING", 409, "This contribution has no reviewed artifact digest. Resubmit the artifact so its exact bytes can be verified.");
  }
  const validation = validateSdsArtifact(contribution.sourceContent);
  if (!validation.valid || !validation.metadata) {
    const diagnostic = validation.issues.slice(0, 5).join(" ");
    fail("SDS_VALIDATION_FAILED", 422, diagnostic || "The reviewed artifact does not pass the configured SDS structural and static checks.");
  }
  const artifactDigest = createHash("sha256").update(contribution.sourceContent, "utf8").digest("hex");
  if (artifactDigest !== contribution.artifactSha256) {
    fail("ARTIFACT_DIGEST_MISMATCH", 409, "The stored artifact no longer matches its reviewed SHA-256 digest. No skill was published.");
  }
  if (validation.metadata.skillName !== contribution.skillName) {
    fail("SKILL_NAME_MISMATCH", 409, "The artifact skill_name does not match this contribution. Submit a corrected artifact for review.");
  }
  if (expectedMetadata && (
    validation.metadata.displayName !== expectedMetadata.displayName
    || validation.metadata.domain !== expectedMetadata.domain
    || validation.metadata.tier !== expectedMetadata.tier
    || validation.metadata.version !== expectedMetadata.version
  )) {
    fail("PUBLISH_METADATA_MISMATCH", 409, "Publish fields must exactly match the approved artifact frontmatter.");
  }

  const normalizedName = normalizeRegistryIdentifier(contribution.skillName);
  if (existingSkillFilePath && isPackagedSkillPath(existingSkillFilePath)) {
    return {
      status: "source_release_required",
      metadata: validation.metadata,
      sourceContent: contribution.sourceContent,
      artifactSha256: artifactDigest,
      filePath: existingSkillFilePath,
    };
  }
  if (packagedSkillNames.has(normalizedName)) {
    return {
      status: "source_release_required",
      metadata: validation.metadata,
      sourceContent: contribution.sourceContent,
      artifactSha256: artifactDigest,
      filePath: null,
    };
  }

  return {
    status: "published",
    metadata: validation.metadata,
    sourceContent: contribution.sourceContent,
    artifactSha256: artifactDigest,
    filePath: `${DB_ONLY_ARTIFACT_DIRECTORY}/${contribution.skillName}/SKILL.md`,
  };
}

function contributionArtifact(contribution: Contribution): ContributionArtifact {
  return {
    id: contribution.id,
    type: contribution.type,
    status: contribution.status,
    skillName: contribution.skillName,
    sourceContent: contribution.sourceContent,
    artifactSha256: contribution.artifactSha256,
    skillId: contribution.skillId,
    prUrl: contribution.prUrl,
  };
}

async function loadPackagedSkillNames(): Promise<Set<string>> {
  const skills = await getAllSkills();
  return new Set(
    skills
      .filter((skill) => isPackagedSkillPath(skill.filePath))
      .map((skill) => normalizeRegistryIdentifier(skill.skillName)),
  );
}

function statusForAction(action: ContributionReviewAction): "approved" | "rejected" | "changes_requested" {
  if (action === "publish") return "approved";
  return REVIEW_STATUS[action];
}

async function publishWithTransaction(
  transaction: Prisma.TransactionClient,
  contribution: Contribution,
  reviewerId: string,
  plan: PublicationPlan,
): Promise<{ skillId: string; publicationStatus: "published" | "already_published" }> {
  if (contribution.skillId) {
    const linkedSkill = await transaction.skill.findUnique({ where: { id: contribution.skillId } });
    if (linkedSkill?.content === contribution.sourceContent) {
      return { skillId: linkedSkill.id, publicationStatus: "already_published" };
    }
    fail("CONTRIBUTION_ALREADY_PUBLISHED", 409, "This contribution is already linked to a different skill state. Submit a new reviewed contribution.");
  }
  if (plan.status !== "published" || !plan.metadata || !plan.sourceContent || !plan.filePath || !plan.artifactSha256) {
    fail("PUBLICATION_NOT_AVAILABLE", 409, "This artifact is not eligible for database publication.");
  }

  const identifierAliases = [...new Set([
    contribution.skillName,
    contribution.skillName.replace(/-/g, "_"),
    contribution.skillName.replace(/_/g, "-"),
  ])];
  const existingSkills = await transaction.skill.findMany({
    where: { skillName: { in: identifierAliases } },
    select: { id: true, skillName: true, filePath: true, featureFlag: true, content: true },
  });
  if (existingSkills.length > 1) {
    fail("SKILL_NAME_ALIAS_CONFLICT", 409, "Multiple skill records use equivalent underscore and hyphen names. Resolve the registry-name conflict before publishing.");
  }
  const existingSkill = existingSkills[0] ?? null;
  if (existingSkill && existingSkill.skillName !== contribution.skillName) {
    fail("SKILL_NAME_ALIAS_CONFLICT", 409, "A skill already uses the equivalent underscore or hyphen name. Use that exact name for the reviewed artifact.");
  }
  if (existingSkill?.featureFlag === false) {
    fail("SKILL_HIDDEN", 409, "This skill is hidden by an administrator. Re-enable it before publishing an update.");
  }

  const publishedSkill = await transaction.skill.upsert({
    where: { skillName: contribution.skillName },
    update: {
      displayName: plan.metadata.displayName,
      tier: plan.metadata.tier,
      domain: plan.metadata.domain,
      content: plan.sourceContent,
      version: plan.metadata.version,
      status: "stable",
      filePath: existingSkill?.filePath ?? plan.filePath,
    },
    create: {
      skillName: contribution.skillName,
      displayName: plan.metadata.displayName,
      tier: plan.metadata.tier,
      domain: plan.metadata.domain,
      content: plan.sourceContent,
      version: plan.metadata.version,
      status: "stable",
      filePath: plan.filePath,
    },
  });

  const linked = await transaction.contribution.updateMany({
    where: {
      id: contribution.id,
      status: "approved",
      skillId: null,
      sourceContent: plan.sourceContent,
      artifactSha256: plan.artifactSha256,
    },
    data: { skillId: publishedSkill.id },
  });
  if (linked.count !== 1) {
    fail("CONTRIBUTION_PUBLICATION_RACE", 409, "The contribution changed during publication. Refresh its review state and try again.");
  }

  await transaction.adminAuditLog.create({
    data: {
      adminId: reviewerId,
      action: "contribution.published",
      targetType: "skill",
      targetId: publishedSkill.id,
      after: JSON.stringify({
        contributionId: contribution.id,
        skillName: publishedSkill.skillName,
        version: plan.metadata.version,
        artifactSha256: plan.artifactSha256,
      }),
    },
  });

  return { skillId: publishedSkill.id, publicationStatus: "published" };
}

function normalizeSourceLineEndings(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}

export function matchesReviewedPackagedSource(submittedSource: string, packagedSource: string): boolean {
  return normalizeSourceLineEndings(submittedSource) === normalizeSourceLineEndings(packagedSource);
}

async function readMatchingPackagedRelease(
  contribution: Contribution,
  expectedMetadata: PublicationPlan["metadata"],
): Promise<SkillArtifact | null> {
  if (!contribution.sourceContent || !expectedMetadata) return null;
  const packagedArtifact = await loadVerifiedSkillArtifact(contribution.skillName);
  if (!packagedArtifact || !isPackagedSkillPath(packagedArtifact.skill.filePath)) return null;
  if (!matchesReviewedPackagedSource(contribution.sourceContent, packagedArtifact.rawContent)) return null;

  const packagedValidation = validateSdsArtifact(packagedArtifact.rawContent);
  if (!packagedValidation.valid || !packagedValidation.metadata) {
    fail("PACKAGED_SOURCE_INVALID", 409, "The deployed packaged artifact does not pass the SDS checks required for release verification.");
  }
  const packagedMetadata = packagedValidation.metadata;
  if (
    packagedMetadata.skillName !== contribution.skillName
    || packagedMetadata.skillName !== expectedMetadata.skillName
    || packagedMetadata.displayName !== expectedMetadata.displayName
    || packagedMetadata.domain !== expectedMetadata.domain
    || packagedMetadata.tier !== expectedMetadata.tier
    || packagedMetadata.version !== expectedMetadata.version
  ) {
    fail("PACKAGED_SOURCE_METADATA_MISMATCH", 409, "The deployed packaged artifact metadata does not match the approved contribution.");
  }
  return packagedArtifact;
}

async function linkVerifiedPackagedRelease(
  transaction: Prisma.TransactionClient,
  contribution: Contribution,
  reviewerId: string,
  packagedArtifact: SkillArtifact,
): Promise<string> {
  const metadata = packagedArtifact.skill;
  const skillNameAliases = [...new Set([
    metadata.skillName,
    metadata.skillName.replace(/-/g, "_"),
    metadata.skillName.replace(/_/g, "-"),
  ])];
  const matchingSkills = await transaction.skill.findMany({
    where: { skillName: { in: skillNameAliases } },
    select: { id: true, skillName: true, featureFlag: true },
  });
  if (matchingSkills.length > 1 || (matchingSkills[0] && matchingSkills[0].skillName !== metadata.skillName)) {
    fail("SKILL_NAME_ALIAS_CONFLICT", 409, "Multiple skill records use equivalent underscore and hyphen names. Resolve the registry-name conflict before verifying this release.");
  }
  if (matchingSkills[0]?.featureFlag === false) {
    fail("SKILL_HIDDEN", 409, "This skill is hidden by an administrator. Re-enable it before completing release verification.");
  }

  const linkedSkill = await transaction.skill.upsert({
    where: { skillName: metadata.skillName },
    update: {
      displayName: metadata.displayName,
      version: metadata.version,
      status: metadata.status,
      domain: metadata.domain,
      subdomain: metadata.subdomain,
      tier: metadata.tier,
      accessLevel: metadata.accessLevel,
      license: metadata.license,
      languages: metadata.languages?.join(",") || "any",
      platforms: metadata.platforms.join(",") || "universal",
      filePath: metadata.filePath,
      content: packagedArtifact.rawContent,
      verticalTags: metadata.tags.join(","),
    },
    create: {
      skillName: metadata.skillName,
      displayName: metadata.displayName,
      version: metadata.version,
      status: metadata.status,
      domain: metadata.domain,
      subdomain: metadata.subdomain,
      tier: metadata.tier,
      accessLevel: metadata.accessLevel,
      license: metadata.license,
      languages: metadata.languages?.join(",") || "any",
      platforms: metadata.platforms.join(",") || "universal",
      filePath: metadata.filePath,
      content: packagedArtifact.rawContent,
      verticalTags: metadata.tags.join(","),
    },
  });

  const linked = await transaction.contribution.updateMany({
    where: {
      id: contribution.id,
      status: "approved",
      skillId: null,
      sourceContent: contribution.sourceContent,
      artifactSha256: contribution.artifactSha256,
    },
    data: { skillId: linkedSkill.id },
  });
  if (linked.count !== 1) {
    fail("CONTRIBUTION_RELEASE_VERIFICATION_RACE", 409, "The contribution changed while its source release was being verified. Refresh and try again.");
  }

  const normalizedDigest = createHash("sha256")
    .update(normalizeSourceLineEndings(packagedArtifact.rawContent), "utf8")
    .digest("hex");
  await transaction.adminAuditLog.create({
    data: {
      adminId: reviewerId,
      action: "contribution.source_release_verified",
      targetType: "skill",
      targetId: linkedSkill.id,
      after: JSON.stringify({
        contributionId: contribution.id,
        skillName: linkedSkill.skillName,
        artifactSha256: contribution.artifactSha256,
        packagedSourceSha256: normalizedDigest,
        filePath: metadata.filePath,
      }),
    },
  });
  return linkedSkill.id;
}

/** Apply a human review and, for database-only SDS artifacts, publish in the same transaction. */
export async function reviewContribution(input: ContributionReviewInput): Promise<ContributionReviewResult> {
  const packagedSkillNames = input.action === "approve" || input.action === "publish"
    ? await loadPackagedSkillNames()
    : new Set<string>();
  let didPublish = false;

  const reviewResult = await prisma.$transaction(async (transaction) => {
    const contribution = await transaction.contribution.findUnique({ where: { id: input.contributionId } });
    if (!contribution) fail("CONTRIBUTION_NOT_FOUND", 404, "Contribution not found.");
    if (input.action === "publish" && contribution.status !== "approved") {
      fail("CONTRIBUTION_NOT_APPROVED", 409, "The specified contribution must be approved before publication.");
    }

    if (input.action !== "approve" && input.action !== "publish") {
      if (contribution.status === statusForAction(input.action)) {
        return {
          contributionId: contribution.id,
          skillName: contribution.skillName,
          status: statusForAction(input.action),
          reviewApplied: false,
          publicationStatus: "not_applicable" as const,
          skillId: contribution.skillId,
          artifactSha256: contribution.artifactSha256,
        };
      }
      if (contribution.status !== "pending" && contribution.status !== "changes_requested") {
        fail("INVALID_CONTRIBUTION_STATE", 409, "This contribution has already been reviewed and cannot be changed from its current state.");
      }
    }

    const existingSkill = await transaction.skill.findUnique({
      where: { skillName: contribution.skillName },
      select: { filePath: true, id: true, content: true, featureFlag: true },
    });
    const plan = input.action === "approve" || input.action === "publish"
      ? planPublication(
          contributionArtifact(contribution),
          packagedSkillNames,
          existingSkill?.filePath ?? null,
          input.expectedMetadata,
        )
      : { status: "not_applicable" as const, metadata: null, sourceContent: null, artifactSha256: null, filePath: null };

    const packagedRelease = plan.status === "source_release_required"
      ? await readMatchingPackagedRelease(contribution, plan.metadata)
      : null;

    if (input.action === "approve" && contribution.status === "approved") {
      if (contribution.skillId) {
        const linkedSkill = await transaction.skill.findUnique({ where: { id: contribution.skillId } });
        if (linkedSkill?.content === contribution.sourceContent) {
          return {
            contributionId: contribution.id,
            skillName: contribution.skillName,
            status: "approved" as const,
            reviewApplied: false,
            publicationStatus: "already_published" as const,
            skillId: linkedSkill.id,
            artifactSha256: contribution.artifactSha256,
          };
        }
        fail("CONTRIBUTION_ALREADY_PUBLISHED", 409, "This contribution is linked to a different skill state.");
      }
      if (plan.status === "source_release_required" && packagedRelease) {
        const skillId = await linkVerifiedPackagedRelease(transaction, contribution, input.reviewerId, packagedRelease);
        didPublish = true;
        return {
          contributionId: contribution.id,
          skillName: contribution.skillName,
          status: "approved" as const,
          reviewApplied: true,
          publicationStatus: "source_release_verified" as const,
          skillId,
          artifactSha256: contribution.artifactSha256,
        };
      }
      if (plan.status === "source_release_required" || plan.status === "not_applicable") {
        return {
          contributionId: contribution.id,
          skillName: contribution.skillName,
          status: "approved" as const,
          reviewApplied: false,
          publicationStatus: plan.status,
          skillId: null,
          artifactSha256: contribution.artifactSha256,
        };
      }
    } else if (input.action === "approve" && contribution.status !== "pending" && contribution.status !== "changes_requested") {
      fail("INVALID_CONTRIBUTION_STATE", 409, "This contribution has already been reviewed and cannot be changed from its current state.");
    }

    if (input.action === "publish" && plan.status === "source_release_required" && !packagedRelease) {
      return {
        contributionId: contribution.id,
        skillName: contribution.skillName,
        status: "approved" as const,
        reviewApplied: false,
        publicationStatus: "source_release_required" as const,
        skillId: contribution.skillId,
        artifactSha256: contribution.artifactSha256,
      };
    }

    if (input.action !== "publish") {
      const nextStatus = statusForAction(input.action);
      const statusUpdate = await transaction.contribution.updateMany({
        where: {
          id: contribution.id,
          status: contribution.status,
          sourceContent: contribution.sourceContent,
          artifactSha256: contribution.artifactSha256,
        },
        data: {
          status: nextStatus,
          reviewNotes: input.reviewNotes ?? null,
          reviewedBy: input.reviewerId,
          updatedAt: new Date(),
        },
      });
      if (statusUpdate.count !== 1) {
        fail("CONTRIBUTION_REVIEW_RACE", 409, "The contribution changed while it was being reviewed. Refresh and try again.");
      }
    }

    let skillId: string | null = null;
    let publicationStatus: ContributionPublicationStatus = plan.status;
    if (packagedRelease) {
      skillId = await linkVerifiedPackagedRelease(transaction, contribution, input.reviewerId, packagedRelease);
      publicationStatus = "source_release_verified";
      didPublish = true;
    } else if (plan.status === "published") {
      const publication = await publishWithTransaction(transaction, contribution, input.reviewerId, plan);
      skillId = publication.skillId;
      publicationStatus = publication.publicationStatus;
      didPublish = publication.publicationStatus === "published";
    }

    if (input.action !== "publish") {
      await transaction.adminAuditLog.create({
        data: {
          adminId: input.reviewerId,
          action: `contribution.${input.action}`,
          targetType: "contribution",
          targetId: contribution.id,
          before: JSON.stringify({ status: contribution.status }),
          after: JSON.stringify({ status: statusForAction(input.action), publicationStatus, reviewNotes: input.reviewNotes ?? null }),
        },
      });
    }

    return {
      contributionId: contribution.id,
      skillName: contribution.skillName,
      status: statusForAction(input.action),
      reviewApplied: publicationStatus !== "already_published",
      publicationStatus,
      skillId,
      artifactSha256: contribution.artifactSha256,
    };
  });

  if (didPublish) invalidateSkillCache();
  return reviewResult;
}
