import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { askUserGuideAssistant, isUserGuideConfigured } from "@/lib/user-guide-assistant";

const guideRequestSchema = z.object({
  query: z.string().trim().min(1, "Please enter a question").max(2000, "Question is too long"),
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

    const { query, history, pageContext } = parseResult.data;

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
