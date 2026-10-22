import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { auth } from "@/lib/auth";

const feedbackSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  messageIndex: z.number().int().min(0).max(10_000),
  rating: z.enum(["positive", "negative"]),
  comment: z.string().trim().max(1000).optional(),
});

export async function POST(req: NextRequest) {
  try {
    // Auth guard - session required
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const parseResult = feedbackSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: "Invalid feedback data",
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { sessionId, messageIndex, rating, comment } = parseResult.data;

    // Create feedback log entry
    const feedbackEntry = {
      timestamp: new Date().toISOString(),
      userId: session.user.id,
      sessionId,
      messageIndex,
      rating,
      comment: comment || null,
      userAgent: req.headers.get("user-agent") || "unknown",
    };

    // Write to log file (since no AssistantFeedback model exists in schema)
    const logDir = join(process.cwd(), "logs");
    const logFile = join(logDir, "skillos-assistant-feedback.jsonl");

    try {
      await mkdir(logDir, { recursive: true });
      await writeFile(
        logFile,
        JSON.stringify(feedbackEntry) + "\n",
        { flag: "a" }
      );
    } catch (writeErr) {
      console.warn(
        "[API/skillos-assistant/feedback] Failed to write feedback log:",
        writeErr instanceof Error ? writeErr.name : "unknown"
      );
      return NextResponse.json(
        { error: "Feedback could not be saved. Please try again later.", code: "FEEDBACK_STORAGE_UNAVAILABLE" },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Feedback recorded",
    });
  } catch (error) {
    console.warn(
      "[API/skillos-assistant/feedback] Unexpected error:",
      error instanceof Error ? error.message : "unknown"
    );
    return NextResponse.json(
      { error: "Unable to record feedback" },
      { status: 500 }
    );
  }
}
