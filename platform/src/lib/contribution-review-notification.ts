import { prisma } from "./prisma";
import type { ContributionReviewAction, ContributionReviewResult } from "./contribution-publication";
import {
  sendContributionApprovedEmail,
  sendContributionApprovedPendingReleaseEmail,
  sendContributionRejectedEmail,
  type ReviewNotificationStatus,
} from "./email";

interface ContributionReviewNotificationInput {
  result: ContributionReviewResult;
  action: ContributionReviewAction;
  reviewNotes?: string;
}

const SKILLOS_PUBLIC_ORIGIN = "https://founderskillos.xyz";

/** Send a post-commit notice without implying delivery or publication that did not occur. */
export async function notifyContributionReview(
  input: ContributionReviewNotificationInput,
): Promise<ReviewNotificationStatus> {
  if (!input.result.reviewApplied) return "not_applicable";

  try {
    const contribution = await prisma.contribution.findUnique({
      where: { id: input.result.contributionId },
      select: { user: { select: { email: true, name: true } } },
    });
    if (!contribution) {
      console.error("[contribution-review-notification] contributor lookup failed", {
        contributionId: input.result.contributionId,
      });
      return "failed";
    }
    const contributor = contribution.user;

    if (input.action === "approve" || input.action === "publish") {
      if (
        (input.result.publicationStatus === "published" || input.result.publicationStatus === "source_release_verified")
        && input.result.skillId
      ) {
        const publishedSkill = await prisma.skill.findUnique({
          where: { id: input.result.skillId },
          select: { skillName: true, displayName: true, version: true, tier: true },
        });
        if (!publishedSkill) {
          console.error("[contribution-review-notification] published skill lookup failed", {
            contributionId: input.result.contributionId,
            skillId: input.result.skillId,
          });
          return "failed";
        }
        return sendContributionApprovedEmail(contributor, {
          skillName: publishedSkill.displayName,
          slug: publishedSkill.skillName,
          version: publishedSkill.version,
          tier: publishedSkill.tier,
          publishedUrl: `${SKILLOS_PUBLIC_ORIGIN}/skills/${encodeURIComponent(publishedSkill.skillName)}`,
          mcpCommand: `activate ${publishedSkill.skillName}`,
        });
      }

      if (input.action === "approve" && input.result.publicationStatus === "source_release_required") {
        return sendContributionApprovedPendingReleaseEmail(contributor, {
          skillName: input.result.skillName,
          slug: input.result.skillName,
          reviewUrl: `${SKILLOS_PUBLIC_ORIGIN}/studio`,
        });
      }
      return "not_applicable";
    }

    if (input.action === "reject" || input.action === "changes_requested") {
      return sendContributionRejectedEmail(
        contributor,
        input.result.skillName,
        input.reviewNotes,
        input.action === "reject" ? "rejected" : "changes_requested",
      );
    }

    return "not_applicable";
  } catch (error) {
    console.error("[contribution-review-notification] post-review notification failed", {
      contributionId: input.result.contributionId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return "failed";
  }
}
