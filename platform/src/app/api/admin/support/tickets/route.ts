/**
 * GET /api/admin/support/tickets
 * Fetch all support tickets with filtering and pagination.
 * Admin-only.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasOperationalAdminCapability } from "@/lib/platform-authorization";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || !(await hasOperationalAdminCapability(session.user.id, "support.manage"))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const category = searchParams.get("category");
  const priority = searchParams.get("priority");
  const search = searchParams.get("search");
  const page = parseInt(searchParams.get("page") ?? "1", 10);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "50", 10), 100);
  const skip = (page - 1) * limit;

  try {
    // Build where clause
    const where: {
      status?: string;
      category?: string;
      priority?: string;
      OR?: Array<Record<string, unknown>>;
    } = {};

    if (status && status !== "all") {
      where.status = status;
    }

    if (category && category !== "all") {
      where.category = category;
    }

    if (priority && priority !== "all") {
      where.priority = priority;
    }

    if (search && search.trim()) {
      where.OR = [
        { ticketNumber: { contains: search, mode: "insensitive" } },
        { subject: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { name: { contains: search, mode: "insensitive" } },
      ];
    }

    const [tickets, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        include: {
          responses: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              authorRole: true,
              authorName: true,
              message: true,
              createdAt: true,
            },
          },
        },
        orderBy: [
          { status: "asc" }, // open first
          { priority: "desc" }, // urgent first
          { createdAt: "desc" },
        ],
        skip,
        take: limit,
      }),
      prisma.supportTicket.count({ where }),
    ]);

    return NextResponse.json({
      tickets,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("[admin/support/tickets GET] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch support tickets" },
      { status: 500 }
    );
  }
}
