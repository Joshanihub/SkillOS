/**
 * GET /api/admin/audit-log
 *
 * Admin-only API endpoint for retrieving application-recorded administrative audit rows.
 * Supports pagination, text search across targets & snapshots, and filtering by
 * action, targetType, targetId, and adminId.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  let session = null;
  try {
    session = await auth();
  } catch (err) {
    console.error("[api/admin/audit-log] Session resolution failed:", err);
  }

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Authentication required", code: "UNAUTHENTICATED" },
      { status: 401 }
    );
  }

  if (session.user.role !== "platform_owner") {
    return NextResponse.json(
      { error: "Forbidden: Administrative access required", code: "FORBIDDEN" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);

  // Pagination bounds
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "25", 10) || 25));
  const skip = (page - 1) * limit;

  // Filters
  const actionFilter = searchParams.get("action")?.trim() || undefined;
  const targetTypeFilter = searchParams.get("targetType")?.trim() || undefined;
  const targetIdFilter = searchParams.get("targetId")?.trim() || undefined;
  const adminIdFilter = searchParams.get("adminId")?.trim() || undefined;
  const query = searchParams.get("q")?.trim() || undefined;

  const whereConditions: Record<string, unknown>[] = [];

  if (actionFilter) {
    whereConditions.push({ action: actionFilter });
  }

  if (targetTypeFilter) {
    whereConditions.push({ targetType: targetTypeFilter });
  }

  if (targetIdFilter) {
    whereConditions.push({ targetId: targetIdFilter });
  }

  if (adminIdFilter) {
    whereConditions.push({ adminId: adminIdFilter });
  }

  if (query) {
    whereConditions.push({
      OR: [
        { action: { contains: query, mode: "insensitive" } },
        { targetId: { contains: query, mode: "insensitive" } },
        { before: { contains: query, mode: "insensitive" } },
        { after: { contains: query, mode: "insensitive" } },
      ],
    });
  }

  const where = whereConditions.length > 0 ? { AND: whereConditions } : {};

  try {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      logs,
      filteredCount,
      totalCount,
      last24hCount,
      actionGroups,
      targetTypeGroups,
    ] = await Promise.all([
      prisma.adminAuditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          admin: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
            },
          },
        },
      }),
      prisma.adminAuditLog.count({ where }),
      prisma.adminAuditLog.count(),
      prisma.adminAuditLog.count({
        where: { createdAt: { gte: oneDayAgo } },
      }),
      prisma.adminAuditLog.groupBy({
        by: ["action"],
        _count: { action: true },
        orderBy: { _count: { action: "desc" } },
      }),
      prisma.adminAuditLog.groupBy({
        by: ["targetType"],
        _count: { targetType: true },
        orderBy: { _count: { targetType: "desc" } },
      }),
    ]);

    const totalPages = Math.ceil(filteredCount / limit);

    return NextResponse.json({
      logs,
      pagination: {
        page,
        limit,
        totalCount: filteredCount,
        totalPages,
      },
      stats: {
        totalAllTime: totalCount,
        last24Hours: last24hCount,
      },
      filters: {
        availableActions: actionGroups.map((g) => ({
          action: g.action,
          count: g._count.action,
        })),
        availableTargetTypes: targetTypeGroups.map((g) => ({
          targetType: g.targetType,
          count: g._count.targetType,
        })),
      },
    });
  } catch (error) {
    console.error("[api/admin/audit-log] Query failed:", error);
    return NextResponse.json(
      { error: "Internal Server Error: Failed to fetch audit logs" },
      { status: 500 }
    );
  }
}
