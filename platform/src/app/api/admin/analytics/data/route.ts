import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/analytics/data
 * 
 * Returns time-series analytics data for the admin dashboard charts.
 * Requires admin authentication.
 * 
 * Query params:
 *   - range: "7d" | "30d" | "90d" | "all"
 *   - format: "json" | "csv" (optional, defaults to json)
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  // Auth check (defense-in-depth: check session + DB role)
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, role: true, platformOwnership: { select: { id: true } } },
  });

  if (!user || (user.role !== "admin" && !user.platformOwnership)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const searchParams = request.nextUrl.searchParams;
  const range = searchParams.get("range") ?? "30d";
  const format = searchParams.get("format") ?? "json";

  // Validate range
  if (!["7d", "30d", "90d", "all"].includes(range)) {
    return NextResponse.json({ error: "Invalid range parameter" }, { status: 400 });
  }

  // Compute startDate based on range
  let startDate: Date;
  const now = new Date();

  switch (range) {
    case "7d":
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case "30d":
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    case "90d":
      startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      break;
    case "all":
      startDate = new Date(0); // epoch
      break;
    default:
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  }

  try {
    // Fetch data in parallel
    const [skillActivations, aiCallRecords, decisionRecords] = await Promise.all([
      // Skill activations
      // WARNING: No pagination - queries all records since startDate. For large date ranges, consider chunking.
      prisma.skillActivation.findMany({
        where: { createdAt: { gte: startDate } },
        select: { createdAt: true },
        orderBy: { createdAt: "asc" },
      }),

      // AI model usage
      // WARNING: No pagination - queries all records since startDate. For large date ranges, consider chunking.
      prisma.aiCallRecord.findMany({
        where: { createdAt: { gte: startDate } },
        select: { model: true },
      }),

      // Decision records for alignment
      // WARNING: No pagination - queries all records since startDate. For large date ranges, consider chunking.
      prisma.decisionRecord.findMany({
        where: {
          createdAt: { gte: startDate },
          idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } },
          aiRecommendation: { not: null },
          alignedWithAi: { not: null },
        },
        select: { createdAt: true, alignedWithAi: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    // Process activationsByDay
    const activationsByDay = aggregateByDay(
      skillActivations.map((a) => a.createdAt)
    );

    // Process modelUsage
    const modelUsageMap = new Map<string, number>();
    for (const record of aiCallRecords) {
      const count = modelUsageMap.get(record.model) ?? 0;
      modelUsageMap.set(record.model, count + 1);
    }
    const modelUsage = Array.from(modelUsageMap.entries())
      .map(([model, count]) => ({ model, count }))
      .sort((a, b) => b.count - a.count);

    // Process alignmentByDay
    // Group by date and calculate alignment percentage
    const alignmentByDate = new Map<string, { aligned: number; total: number }>();
    for (const record of decisionRecords) {
      const dateKey = record.createdAt.toISOString().split("T")[0];
      const existing = alignmentByDate.get(dateKey) ?? { aligned: 0, total: 0 };
      existing.total += 1;
      if (record.alignedWithAi) {
        existing.aligned += 1;
      }
      alignmentByDate.set(dateKey, existing);
    }

    const alignmentByDay = Array.from(alignmentByDate.entries())
      .map(([date, { aligned, total }]) => ({
        date,
        alignmentPct: total > 0 ? (aligned / total) * 100 : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const data = {
      activationsByDay,
      modelUsage,
      alignmentByDay,
    };

    // Return CSV format if requested
    if (format === "csv") {
      const csv = convertToCSV(data);

      // Log audit entry for CSV export
      await prisma.adminAuditLog.create({
        data: {
          action: "EXPORT_ANALYTICS",
          targetType: "ANALYTICS",
          targetId: range,
          adminId: user.id,
          before: JSON.stringify({ range, format }),
          after: JSON.stringify({
            activations: activationsByDay.length,
            models: modelUsage.length,
          }),
        },
      });

      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="analytics-${range}-${new Date().toISOString().split("T")[0]}.csv"`,
        },
      });
    }

    // Log audit entry for JSON view
    await prisma.adminAuditLog.create({
      data: {
        action: "VIEW_ANALYTICS",
        targetType: "ANALYTICS",
        targetId: range,
        adminId: user.id,
        before: JSON.stringify({ range, format }),
        after: JSON.stringify({
          activations: activationsByDay.length,
          models: modelUsage.length,
        }),
      },
    });

    // Return JSON by default
    return NextResponse.json(data);
  } catch (error) {
    console.error("[admin/analytics/data] Failed to fetch analytics data:", error);
    return NextResponse.json(
      { error: "Failed to fetch analytics data" },
      { status: 500 }
    );
  }
}

/**
 * Aggregate timestamps by day and return an array of { date, count }.
 */
function aggregateByDay(timestamps: Date[]): Array<{ date: string; count: number }> {
  const countsByDate = new Map<string, number>();

  for (const timestamp of timestamps) {
    const dateKey = timestamp.toISOString().split("T")[0]; // YYYY-MM-DD
    const count = countsByDate.get(dateKey) ?? 0;
    countsByDate.set(dateKey, count + 1);
  }

  return Array.from(countsByDate.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Convert analytics data to CSV format.
 */
function convertToCSV(data: {
  activationsByDay: Array<{ date: string; count: number }>;
  modelUsage: Array<{ model: string; count: number }>;
  alignmentByDay: Array<{ date: string; alignmentPct: number }>;
}): string {
  const lines: string[] = [];

  // Activations section
  lines.push("Activations by Day");
  lines.push("Date,Count");
  for (const row of data.activationsByDay) {
    lines.push(`${row.date},${row.count}`);
  }
  lines.push("");

  // Model usage section
  lines.push("Model Usage");
  lines.push("Model,Count");
  for (const row of data.modelUsage) {
    lines.push(`${row.model},${row.count}`);
  }
  lines.push("");

  // Alignment section
  lines.push("Decision Alignment by Day");
  lines.push("Date,Alignment %");
  for (const row of data.alignmentByDay) {
    lines.push(`${row.date},${row.alignmentPct.toFixed(2)}`);
  }

  return lines.join("\n");
}
