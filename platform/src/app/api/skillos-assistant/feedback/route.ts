import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { AssistantFeedbackStorageError, recordAssistantFeedback } from "@/lib/assistant-feedback";
import { checkRateLimit, getRateLimitHeaders } from "@/lib/rate-limit";

const AUTHENTICATED_FEEDBACK_RATE_LIMIT = { limit: 120, windowMs: 60 * 60 * 1000 };

const feedbackSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  messageIndex: z.number().int().min(0).max(10_000),
  rating: z.enum(["positive", "negative"]),
  comment: z.string().trim().max(1000).optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  let session: { user?: { id?: string | null } } | null;
  try {
    session = await auth();
  } catch {
    return NextResponse.json(
      { error: "Sign-in could not be verified. Retry after refreshing the page.", code: "AUTH_UNAVAILABLE" },
      { status: 503 },
    );
  }

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Authentication required", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const rateLimit = checkRateLimit(`skillos-assistant-feedback:${session.user.id}`, AUTHENTICATED_FEEDBACK_RATE_LIMIT);
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: "Too many feedback submissions. Please try again later.", code: "RATE_LIMITED" },
      { status: 429, headers: getRateLimitHeaders(rateLimit) },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON.", code: "INVALID_JSON" },
      { status: 400 },
    );
  }

  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid feedback data", details: parsed.error.flatten().fieldErrors, code: "INVALID_FEEDBACK" },
      { status: 400 },
    );
  }

  const { sessionId, messageIndex, rating, comment } = parsed.data;
  const feedbackKey = createHash("sha256")
    .update(`${session.user.id}\0${sessionId}\0${messageIndex}`)
    .digest("hex");

  try {
    await recordAssistantFeedback({
      source: "skillos_assistant",
      feedbackKey,
      userId: session.user.id,
      rating,
      comment,
    });

    return NextResponse.json({ success: true, message: "Feedback recorded" }, {
      headers: getRateLimitHeaders(rateLimit),
    });
  } catch (error) {
    if (error instanceof AssistantFeedbackStorageError) {
      return NextResponse.json(
        { error: "Feedback could not be saved. Please try again later.", code: "FEEDBACK_STORAGE_UNAVAILABLE" },
        { status: 503 },
      );
    }

    console.error("[API/skillos-assistant/feedback] request failed", {
      component: "skillos-assistant-feedback",
      check: "feedback-write",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Unable to record feedback", code: "FEEDBACK_WRITE_FAILED" },
      { status: 500 },
    );
  }
}
