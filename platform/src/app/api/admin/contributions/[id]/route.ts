/**
 * PATCH /api/admin/contributions/[id]
 * Approve, reject, or request changes on a Contribution.
 * Also supports POST (from HTML forms which can't send PATCH).
 * Admin-only. Review, publication, and audit writes are transactional.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  ContributionReviewError,
  reviewContribution,
  type ContributionReviewResult,
} from "@/lib/contribution-publication";
import { notifyContributionReview } from "@/lib/contribution-review-notification";

const VALID_ACTIONS = ["approve", "reject", "changes_requested", "publish"] as const;
type Action = (typeof VALID_ACTIONS)[number];
const reviewRequestSchema = z.object({
  action: z.enum(VALID_ACTIONS),
  review_notes: z.string().max(5_000).optional(),
}).strict();

async function handleAction(req: NextRequest, id: string) {
  const session = await auth();
  if (!session?.user?.id || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const contentType = req.headers.get("content-type") ?? "";
  let requestBody: unknown;
  try {
    if (contentType.includes("application/json")) {
      requestBody = await req.json();
    } else {
      const form = await req.formData();
      requestBody = {
        action: form.get("action") ?? "reject",
        review_notes: form.get("review_notes") ?? undefined,
      };
    }
  } catch {
    return NextResponse.json({ error: "Review request body is invalid.", code: "INVALID_REVIEW_BODY" }, { status: 400 });
  }
  const parsedBody = reviewRequestSchema.safeParse(requestBody);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "Choose a valid review action and use notes no longer than 5,000 characters.", code: "INVALID_REVIEW_INPUT" }, { status: 400 });
  }
  const { action, review_notes: reviewNotes } = parsedBody.data;

  let reviewResult: ContributionReviewResult;
  try {
    reviewResult = await reviewContribution({
      contributionId: id,
      reviewerId: session.user.id,
      action,
      reviewNotes,
    });
  } catch (error) {
    if (error instanceof ContributionReviewError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[api/admin/contributions] atomic review/publication failed", {
      contributionId: id,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json({ error: "Review could not be saved. No successful review or publication was recorded.", code: "REVIEW_UNAVAILABLE" }, { status: 503 });
  }

  let notificationStatus: "accepted" | "unconfigured" | "failed" | "not_applicable" = "not_applicable";
  try {
    notificationStatus = await notifyContributionReview({ result: reviewResult, action, reviewNotes });
  } catch (error) {
    // Notification is post-commit and must never undo a completed review.
    console.error("[api/admin/contributions] post-commit notification failed", {
      contributionId: id,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    notificationStatus = "failed";
  }

  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/admin/review");
    revalidatePath("/admin/skills");
    revalidatePath("/skills");
    revalidatePath("/marketplace");
  } catch (error) {
    console.error("[api/admin/contributions] cache revalidation failed", {
      contributionId: id,
      errorType: error instanceof Error ? error.name : "unknown",
    });
  }

  if (!contentType.includes("application/json")) {
    return NextResponse.redirect(new URL("/admin/review", req.url));
  }

  return NextResponse.json({
    success: true,
    id,
    status: reviewResult.status,
    reviewApplied: reviewResult.reviewApplied,
    skillName: reviewResult.skillName,
    publicationStatus: reviewResult.publicationStatus,
    skillId: reviewResult.skillId,
    artifactSha256: reviewResult.artifactSha256,
    notificationStatus,
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleAction(req, id);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handleAction(req, id);
}
