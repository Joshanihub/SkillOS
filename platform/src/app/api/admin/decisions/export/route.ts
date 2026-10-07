import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/decisions/export
 * 
 * Exports decision records as CSV for admin download.
 * Requires admin authentication.
 */
export async function GET(): Promise<NextResponse> {
  // Auth check
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const decisions = await prisma.decisionRecord.findMany({
      where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        type: true,
        context: true,
        aiModel: true,
        aiRecommendation: true,
        aiConfidence: true,
        humanDecision: true,
        humanDecisionConfidence: true,
        alignedWithAi: true,
        outcomeRecordedAt: true,
        outcomeAiWasCorrect: true,
        outcomeHumanWasCorrect: true,
        aiAccountabilityTriggered: true,
        humanAccountabilityTriggered: true,
        reviewed: true,
        createdAt: true,
      },
    });

    // Build CSV
    const headers = [
      "ID",
      "Type",
      "Context",
      "AI Model",
      "AI Recommendation",
      "AI Confidence",
      "Human Decision",
      "Human Confidence",
      "Aligned",
      "Outcome Recorded",
      "AI Correct",
      "Human Correct",
      "AI Accountability",
      "Human Accountability",
      "Reviewed",
      "Created At",
    ];

    const rows = decisions.map((d) => [
      escapeCSV(d.id),
      escapeCSV(d.type),
      escapeCSV(d.context),
      escapeCSV(d.aiModel),
      escapeCSV(d.aiRecommendation),
      escapeCSV(d.aiConfidence),
      escapeCSV(d.humanDecision),
      escapeCSV(d.humanDecisionConfidence),
      d.alignedWithAi ? "Yes" : "No",
      d.outcomeRecordedAt ? d.outcomeRecordedAt.toISOString() : "",
      d.outcomeAiWasCorrect === null ? "" : d.outcomeAiWasCorrect ? "Yes" : "No",
      d.outcomeHumanWasCorrect === null ? "" : d.outcomeHumanWasCorrect ? "Yes" : "No",
      d.aiAccountabilityTriggered ? "Yes" : "No",
      d.humanAccountabilityTriggered ? "Yes" : "No",
      d.reviewed ? "Yes" : "No",
      d.createdAt.toISOString(),
    ]);

    const csv = [
      headers.join(","),
      ...rows.map((row) => row.join(",")),
    ].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="decision-records-${new Date().toISOString().split("T")[0]}.csv"`,
      },
    });
  } catch (error) {
    console.error("[admin/decisions/export] Failed to export decisions:", error);
    return NextResponse.json(
      { error: "Failed to export decisions" },
      { status: 500 }
    );
  }
}

/**
 * Escape CSV field value.
 * Wraps in quotes if it contains comma, newline, or quote.
 */
function escapeCSV(value: string): string {
  if (value.includes(",") || value.includes("\n") || value.includes('"')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
