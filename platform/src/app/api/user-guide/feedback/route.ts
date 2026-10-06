import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordAssistantFeedback } from "@/lib/assistant-feedback";

const feedbackSchema = z.object({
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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = feedbackSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid feedback payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await recordAssistantFeedback(parsed.data);

    return NextResponse.json({ ok: true, id: result.id });
  } catch (err) {
    console.warn("[API/user-guide/feedback] Error recording feedback:", err instanceof Error ? err.name : "unknown");
    return NextResponse.json(
      { ok: false, error: "Unable to record feedback" },
      { status: 500 }
    );
  }
}
