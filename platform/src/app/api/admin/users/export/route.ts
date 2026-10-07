/**
 * api/admin/users/export/route.ts
 *
 * GET /api/admin/users/export
 *   - Admin-gated users export to CSV
 *   - Query params:
 *       q?: string (search across name, email, githubHandle)
 *       plan?: string (filter by subscription plan)
 *   - Returns CSV with columns: Name, Email, Plan, Role, Contributions, JoinDate
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  // 1. Auth check (defense-in-depth: check session + DB role)
  let session = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[admin/users/export] Unable to resolve session.", {
      errorType: error instanceof Error ? error.name : "unknown",
    });
  }

  if (!session?.user?.email) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, role: true },
  });

  if (user?.role !== "admin") {
    return NextResponse.json(
      { error: "Administrator access required.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() || "";
  const planFilter = searchParams.get("plan")?.trim() || "";

  const where = {
    AND: [
      query
        ? {
          OR: [
            { name: { contains: query, mode: "insensitive" as const } },
            { email: { contains: query, mode: "insensitive" as const } },
            { githubHandle: { contains: query, mode: "insensitive" as const } },
          ],
        }
        : {},
      planFilter
        ? { subscription: { plan: planFilter } }
        : {},
    ],
  };

  try {
    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        subscription: {
          select: {
            plan: true,
          },
        },
        _count: {
          select: {
            contributions: true,
          },
        },
      },
    });

    // Build CSV
    const headers = ["Name", "Email", "Plan", "Role", "Contributions", "JoinDate"];
    const rows = users.map((u) => [
      escapeCsvField(u.name ?? ""),
      escapeCsvField(u.email ?? ""),
      escapeCsvField(u.subscription?.plan ?? "free"),
      escapeCsvField(u.role),
      String(u._count.contributions),
      u.createdAt.toISOString().split("T")[0], // YYYY-MM-DD
    ]);

    const csv = [
      headers.join(","),
      ...rows.map((row) => row.join(",")),
    ].join("\n");

    // Log audit entry
    await prisma.adminAuditLog.create({
      data: {
        action: "EXPORT_USERS",
        targetType: "USER",
        targetId: `${users.length}_users`,
        adminId: user.id,
        before: JSON.stringify({ query, planFilter }),
        after: JSON.stringify({ count: users.length }),
      },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="users-export-${new Date().toISOString().split("T")[0]}.csv"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (error) {
    console.error("[admin/users/export] database error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Database error while exporting users.", code: "DATABASE_ERROR" },
      { status: 503 },
    );
  }
}

/**
 * Escape CSV field values according to RFC 4180:
 * - Fields containing comma, quote, or newline must be quoted
 * - Quotes within fields must be doubled
 * - Formula injection prevention: prefix with single-quote for formula chars
 */
export function escapeCsvField(value: string): string {
  if (!value) return '""';

  // Prevent formula injection by prepending single-quote to formula characters
  if (/^[=+@\-\t]/.test(value)) {
    const escaped = value.replace(/"/g, '""');
    return `"'${escaped}"`;
  }

  const needsQuoting = /[",\n\r]/.test(value);
  if (!needsQuoting) return value;

  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}
