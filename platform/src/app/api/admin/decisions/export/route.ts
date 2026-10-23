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
  // Auth check (defense-in-depth: check session + DB role)
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, role: true, platformOwnership: { select: { id: true } } },
  });

  if (!user?.platformOwnership) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    // WARNING: No pagination - exports all non-demo decisions. Monitor production table size.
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
      escapeCSV(d.aiModel ?? ""),
      escapeCSV(d.aiRecommendation ?? ""),
      escapeCSV(d.aiConfidence ?? ""),
      escapeCSV(d.humanDecision),
      escapeCSV(d.humanDecisionConfidence),
      d.alignedWithAi === null ? "Not compared" : d.alignedWithAi ? "Yes" : "No",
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

    // Log audit entry
    await prisma.adminAuditLog.create({
      data: {
        action: "EXPORT_DECISIONS",
        targetType: "DECISION",
        targetId: `${decisions.length}_decisions`,
        adminId: user.id,
        before: JSON.stringify({}),
        after: JSON.stringify({ count: decisions.length }),
      },
    });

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
 * Escape CSV field value with formula injection prevention.
 * - Wraps in quotes if it contains comma, newline, or quote
 * - Prefixes with single-quote to neutralize formula chars (=, +, @, -, tab)
 */
function escapeCSV(value: string): string {
  if (!value) return '""';

  // Prevent formula injection by prepending single-quote to formula characters
  if (/^[=+@\-\t]/.test(value)) {
    const escaped = value.replace(/"/g, '""');
    return `"'${escaped}"`;
  }

  if (value.includes(",") || value.includes("\n") || value.includes('"')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
