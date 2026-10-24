import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AssistantFeedbackStorageError, recordAssistantFeedback } from "@/lib/assistant-feedback";
import { checkRateLimit, getRateLimitHeaders } from "@/lib/rate-limit";

const USER_GUIDE_FEEDBACK_RATE_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };

const feedbackSchema = z.object({
  feedbackKey: z.string().trim().min(1).max(200).optional(),
  rating: z.enum(["helpful", "unhelpful"]),
  reasonCategory: z
    .enum([
      "not_answered",
      "confusing",
      "not_useful",
      "broken",
      "needed_human",
      "other",
    ])
    .optional(),
  userComment: z.string().trim().max(1000).optional(),
  messageQuery: z.string().trim().max(500).optional(),
  currentPath: z.string().trim().max(200).optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const forwardedClientIp = process.env.VERCEL === "1"
    ? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    : undefined;
  const rateLimitKey = forwardedClientIp
    ? `user-guide-feedback:${forwardedClientIp}`
    : "user-guide-feedback:unattributed-client";
  const rateLimit = checkRateLimit(rateLimitKey, USER_GUIDE_FEEDBACK_RATE_LIMIT);
  if (!rateLimit.success) {
    return NextResponse.json(
      { ok: false, error: "Too many feedback submissions. Please try again later.", code: "RATE_LIMITED" },
      { status: 429, headers: getRateLimitHeaders(rateLimit) },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Request body must be valid JSON.", code: "INVALID_JSON" },
      { status: 400 },
    );
  }

  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid feedback payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const { feedbackKey, ...feedbackFields } = parsed.data;
    const saved = await recordAssistantFeedback({
      source: "user_guide",
      feedbackKey: feedbackKey ?? randomUUID(),
      ...feedbackFields,
    });
    return NextResponse.json({ ok: true, id: saved.id }, {
      headers: getRateLimitHeaders(rateLimit),
    });
  } catch (error) {
    if (error instanceof AssistantFeedbackStorageError) {
      return NextResponse.json(
        { ok: false, error: "Feedback could not be saved. Please retry later.", code: "FEEDBACK_STORAGE_UNAVAILABLE" },
        { status: 503 },
      );
    }

    console.error("[API/user-guide/feedback] request failed", {
      component: "user-guide-feedback",
      check: "feedback-write",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { ok: false, error: "Unable to record feedback", code: "FEEDBACK_WRITE_FAILED" },
      { status: 500 },
    );
  }
}
