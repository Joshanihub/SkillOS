import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getDecisionAccountabilitySummary } from "@/lib/decision-accountability-store";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * Returns aggregate accountability metrics without exposing individual decision content.
 * Failure mode: unavailable storage produces a structured 503 rather than fabricated zeroes.
 */
export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) return errorResponse(403, "Administrator access is required.", "FORBIDDEN");

  try {
    return NextResponse.json({ summary: await getDecisionAccountabilitySummary() });
  } catch (error) {
    console.error("[decision-accountability] summary failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Decision accountability storage is unavailable.", "DECISION_STORAGE_UNAVAILABLE");
  }
}
