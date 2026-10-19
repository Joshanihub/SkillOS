/**
 * api/admin/audit/route.ts
 *
 * Admin endpoint for viewing and querying audit logs
 * Requires admin role
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { queryAuditLogs, getAdminAuditSummary, detectSuspiciousAdminActivity, type AuditAction } from "@/lib/audit-log";

export async function GET(req: NextRequest) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Admin-only endpoint
  if (session.user.role !== "platform_owner") {
    return NextResponse.json({ error: "Forbidden - Platform owner access required" }, { status: 403 });
  }

  const { searchParams } = req.nextUrl;
  const action = searchParams.get("action");
  const command = searchParams.get("command") || "query";

  try {
    // Command: query - Get audit logs with filters
    if (command === "query") {
      const adminId = searchParams.get("adminId") || undefined;
      const targetType = searchParams.get("targetType") || undefined;
      const targetId = searchParams.get("targetId") || undefined;
      const limit = parseInt(searchParams.get("limit") || "100", 10);
      const days = parseInt(searchParams.get("days") || "30", 10);

      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const logs = await queryAuditLogs({
        adminId,
        action: action as AuditAction | undefined,
        targetType,
        targetId,
        startDate,
        limit,
      });

      return NextResponse.json({
        logs,
        count: logs.length,
        filters: { adminId, action, targetType, targetId, days },
      });
    }

    // Command: summary - Get audit summary for an admin
    if (command === "summary") {
      const adminId = searchParams.get("adminId");
      if (!adminId) {
        return NextResponse.json({ error: "adminId required for summary" }, { status: 400 });
      }

      const days = parseInt(searchParams.get("days") || "30", 10);
      const summary = await getAdminAuditSummary(adminId, days);

      return NextResponse.json(summary);
    }

    // Command: suspicious - Check for suspicious activity
    if (command === "suspicious") {
      const adminId = searchParams.get("adminId");
      if (!adminId) {
        return NextResponse.json({ error: "adminId required for suspicious check" }, { status: 400 });
      }

      const result = await detectSuspiciousAdminActivity(adminId);

      return NextResponse.json(result);
    }

    // Command: stats - Get overall audit statistics
    if (command === "stats") {
      const days = parseInt(searchParams.get("days") || "7", 10);
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const allLogs = await queryAuditLogs({ startDate, limit: 10000 });

      // Aggregate statistics
      const actionCounts: Record<string, number> = {};
      const targetTypeCounts: Record<string, number> = {};
      const adminCounts: Record<string, number> = {};

      for (const log of allLogs) {
        actionCounts[log.action] = (actionCounts[log.action] || 0) + 1;
        targetTypeCounts[log.targetType] = (targetTypeCounts[log.targetType] || 0) + 1;
        adminCounts[log.adminId] = (adminCounts[log.adminId] || 0) + 1;
      }

      return NextResponse.json({
        period: { days, since: startDate },
        totalEvents: allLogs.length,
        actionBreakdown: actionCounts,
        targetTypeBreakdown: targetTypeCounts,
        topAdmins: Object.entries(adminCounts)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 10)
          .map(([adminId, count]) => ({ adminId, eventCount: count })),
      });
    }

    return NextResponse.json({ error: "Invalid command" }, { status: 400 });
  } catch (error) {
    console.error("[Audit API] Error:", error);
    return NextResponse.json(
      { error: "Failed to query audit logs" },
      { status: 500 }
    );
  }
}
