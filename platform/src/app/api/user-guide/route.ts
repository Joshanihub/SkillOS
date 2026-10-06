import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  askUserGuideAssistant,
  streamUserGuideAssistant,
  isUserGuideConfigured,
} from "@/lib/user-guide-assistant";

const guideRequestSchema = z.object({
  query: z.string().trim().min(1, "Please enter a question").max(2000, "Question is too long"),
  stream: z.boolean().optional(),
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
});

export async function GET() {
  return NextResponse.json({
    ok: true,
    configured: isUserGuideConfigured(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parseResult = guideRequestSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Invalid request",
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const { query, history, pageContext, stream } = parseResult.data;

    // Real SSE streaming mode when requested
    if (stream || req.headers.get("accept")?.includes("text/event-stream")) {
      const encoder = new TextEncoder();
      const customReadable = new ReadableStream({
        async start(controller) {
          try {
            for await (const event of streamUserGuideAssistant({
              query,
              history,
              pageContext,
            })) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            }
          } catch (streamErr) {
            console.warn(
              "[API/user-guide] Stream error:",
              streamErr instanceof Error ? streamErr.name : "unknown"
            );
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "error",
                  message:
                    "The assistant is taking longer than usual to respond. Please try again in a moment.",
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

    const result = await askUserGuideAssistant({
      query,
      history,
      pageContext,
    });

    return NextResponse.json({
      ok: true,
      answer: result.answer,
      suggestions: result.suggestions,
      actions: result.actions,
      epistemicStatus: result.epistemicStatus,
      supportHandoff: result.supportHandoff,
      operational: result.operational,
    });
  } catch (error) {
    console.warn("[API/user-guide] Unexpected error in guide route:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json(
      {
        ok: false,
        error: "Unable to process guide request",
      },
      { status: 500 }
    );
  }
}
