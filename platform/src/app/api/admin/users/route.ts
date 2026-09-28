/**
 * api/admin/users/route.ts
 *
 * BUILD X — Admin Users JSON API
 *
 * GET /api/admin/users
 *   - Admin-gated (role === "admin" via session + DB check)
 *   - Query params:
 *       q?: string (search across name, email, githubHandle)
 *       plan?: string (filter by subscription plan)
 *       page?: number (default 1)
 *       pageSize?: number (default 25, max 100)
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
    console.error("[admin/users] Unable to resolve session.", {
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

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() || "";
  const planFilter = searchParams.get("plan")?.trim() || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") || "25", 10)));
  const skip = (page - 1) * pageSize;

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
    const [users, totalCount] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          email: true,
          githubHandle: true,
          role: true,
          image: true,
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
      }),
      prisma.user.count({ where }),
    ]);

    return NextResponse.json(
      {
        users,
        pagination: {
          page,
          pageSize,
          total: totalCount,
          totalPages: Math.ceil(totalCount / pageSize),
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      },
    );
  } catch (error) {
    console.error("[admin/users] database error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Database error while fetching users.", code: "DATABASE_ERROR" },
      { status: 503 },
    );
  }
}
