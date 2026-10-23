/**
 * POST /api/admin/skills/approve
 * Compatibility endpoint that delegates to the shared contribution review path.
 * The existing request shape is retained while review/publication writes stay atomic.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ContributionReviewError, reviewContribution } from "@/lib/contribution-publication";
import { notifyContributionReview } from "@/lib/contribution-review-notification";

const VALID_STATUSES = ["approved", "rejected", "changes_requested"] as const;
const reviewSchema = z.object({
  contributionId: z.string().trim().min(1).max(128),
  status: z.enum(VALID_STATUSES),
  reviewNotes: z.string().max(5_000).optional(),
}).strict();

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let requestBody: unknown;
  try {
    requestBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = reviewSchema.safeParse(requestBody);
  if (!parsed.success) {
    return NextResponse.json({
      error: `Provide a contributionId, a valid status (${VALID_STATUSES.join(", ")}), and notes no longer than 5,000 characters.`,
      code: "INVALID_REVIEW_INPUT",
    }, { status: 400 });
  }
  const { contributionId, status, reviewNotes } = parsed.data;
  const action = status === "approved" ? "approve" : status === "rejected" ? "reject" : "changes_requested";

  try {
    const result = await reviewContribution({
      contributionId,
      reviewerId: session.user.id,
      action,
      reviewNotes,
    });
    const notificationStatus = await notifyContributionReview({ result, action, reviewNotes });

    try {
      const { revalidatePath } = await import("next/cache");
      revalidatePath("/admin");
      revalidatePath("/admin/review");
      revalidatePath("/admin/skills");
      revalidatePath("/skills");
      revalidatePath("/marketplace");
    } catch (error) {
      console.error("[admin/skills/approve] cache revalidation failed", {
        contributionId,
        errorType: error instanceof Error ? error.name : "unknown",
      });
    }

    const message = result.publicationStatus === "published"
      ? `Contribution ${result.status} and published.`
      : result.publicationStatus === "source_release_required"
        ? `Contribution ${result.status}; a reviewed source release is still required.`
        : `Contribution ${result.status}.`;
    return NextResponse.json({
      success: true,
      contributionId,
      status: result.status,
      reviewApplied: result.reviewApplied,
      skillName: result.skillName,
      publicationStatus: result.publicationStatus,
      skillId: result.skillId,
      artifactSha256: result.artifactSha256,
      notificationStatus,
      message,
    });
  } catch (error) {
    if (error instanceof ContributionReviewError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[admin/skills/approve] review failed", {
      contributionId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json({
      error: "Review could not be saved. No successful review or publication was recorded.",
      code: "REVIEW_UNAVAILABLE",
    }, { status: 503 });
  }
}
