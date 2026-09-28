/**
 * api/admin/users/export/route.ts
 *
 * BUILD X — Admin Users CSV Export
 *
 * GET /api/admin/users/export
 *   - Admin-gated (role === "admin" via session + DB check)
 *   - Supports query params: ?q=...&plan=...
 *   - RFC 4180 compliant CSV formatting with CSV injection mitigation
 *   - Columns: id, name, email, githubHandle, role, plan, subscriptionStatus,
 *              contributionsCount, orgMembershipsCount, createdAt
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Mitigates CSV Formula Injection (=, +, -, @, tab, CR) and RFC 4180 escapes cell values.
 */
export function sanitizeCell(v: string | number | null | undefined): string {
  if (v == null) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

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
    select: { role: true },
  });

  if (user?.role !== "admin") {
    return NextResponse.json(
      { error: "Administrator access required.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  // 2. Parse query parameters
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

  // 3. Fetch data with reasonable cap to protect against memory exhaustion
  const MAX_EXPORT_RECORDS = 10000;
  let users;

  try {
    users = await prisma.user.findMany({
      where,
      take: MAX_EXPORT_RECORDS,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        githubHandle: true,
        role: true,
        createdAt: true,
        subscription: {
          select: {
            plan: true,
            status: true,
          },
        },
        _count: {
          select: {
            contributions: true,
            orgMemberships: true,
          },
        },
      },
    });
  } catch (error) {
    console.error("[admin/users/export] database query error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Database error while fetching users.", code: "DATABASE_ERROR" },
      { status: 503 },
    );
  }

  // 4. CSV generation with injection sanitization

  const headers = [
    "id",
    "name",
    "email",
    "githubHandle",
    "role",
    "plan",
    "subscriptionStatus",
    "contributionsCount",
    "orgMembershipsCount",
    "createdAt",
  ];

  const rows = users.map((u) => [
    sanitizeCell(u.id),
    sanitizeCell(u.name),
    sanitizeCell(u.email),
    sanitizeCell(u.githubHandle),
    sanitizeCell(u.role),
    sanitizeCell(u.subscription?.plan ?? "free"),
    sanitizeCell(u.subscription?.status ?? "active"),
    sanitizeCell(u._count.contributions),
    sanitizeCell(u._count.orgMemberships),
    sanitizeCell(u.createdAt.toISOString()),
  ]);

  const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `skillos-users-${dateStr}.csv`;

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
