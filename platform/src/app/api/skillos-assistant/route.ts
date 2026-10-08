import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  askAssistant,
  streamAssistant,
  isAssistantConfigured,
} from "@/lib/skillos-assistant";
import { auth } from "@/lib/auth";

const assistantRequestSchema = z.object({
  query: z.string().trim().min(1, "Please enter a question").max(1500, "Question is too long"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().max(1000),
      })
    )
    .optional(),
  pageContext: z
    .object({
      path: z.string().optional(),
      skillName: z.string().optional(),
    })
    .optional(),
  onboardingState: z
    .object({
      apiKeyCreated: z.boolean(),
      registryOpened: z.boolean(),
      skillActivated: z.boolean(),
      isFirstVisit: z.boolean(),
    })
    .optional(),
});

export async function GET() {
  return NextResponse.json({
    configured: isAssistantConfigured(),
    status: isAssistantConfigured() ? "ok" : "degraded",
  });
}

export async function POST(req: NextRequest) {
  try {
    // Auth guard - session required
    const session = await auth();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const parseResult = assistantRequestSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: "Invalid request",
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { query, history, pageContext, onboardingState } = parseResult.data;

    // Check if streaming is requested (SSE mode)
    if (req.headers.get("accept")?.includes("text/event-stream")) {
      const encoder = new TextEncoder();
      const customReadable = new ReadableStream({
        async start(controller) {
          try {
            for await (const event of streamAssistant({
              query,
              history,
              pageContext,
              onboardingState,
            })) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            }
          } catch (streamErr) {
            console.warn(
              "[API/skillos-assistant] Stream error:",
              streamErr instanceof Error ? streamErr.message : "unknown"
            );
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "error",
                  message: "The assistant is taking longer than usual to respond. Please try again in a moment.",
                })}\n\n`
              )
            );
          } finally {
            controller.close();
          }
        },
      });

      return new Response(customReadable, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    // Non-streaming mode
    const result = await askAssistant({
      query,
      history,
      pageContext,
      onboardingState,
    });

    return NextResponse.json({
      answer: result.answer,
      suggestions: result.suggestions,
      actions: result.actions,
      epistemicStatus: result.epistemicStatus,
      operational: result.operational,
    });
  } catch (error) {
    console.warn(
      "[API/skillos-assistant] Unexpected error:",
      error instanceof Error ? error.message : "unknown"
    );
    return NextResponse.json(
      { error: "Unable to process assistant request" },
      { status: 500 }
    );
  }
}