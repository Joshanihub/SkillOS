import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Session = { user?: { role?: string } } | null;

/**
 * Core handler — accepts an optional session override for unit-test injection.
 * Production usage: pass no sessionOverride; auth() is called normally.
 * Test usage: pass a stub session (or null) to avoid Next.js request-scope headers.
 */
export async function handleGetAttribution(
  req: NextRequest,
  sessionOverride?: Session
): Promise<NextResponse> {
  const session: Session =
    sessionOverride !== undefined ? sessionOverride : await auth();

  if (!session?.user) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const role = session.user.role;
  if (role !== "admin" && role !== "platform_owner") {
    return NextResponse.json(
      { error: "Forbidden: operator access required" },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const campaign = url.searchParams.get("campaign");
  const limit = Math.min(
    parseInt(url.searchParams.get("limit") || "100", 10),
    500
  );

  const whereClause: { utmCampaign?: string } = {};
  if (campaign) {
    whereClause.utmCampaign = campaign;
  }

  try {
    const records = await prisma.userAttribution.findMany({
      where: whereClause,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userId: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
        utmContent: true,
        utmTerm: true,
        referrerHost: true,
        landingPath: true,
        touchTimestamp: true,
        consentedAt: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      records,
      count: records.length,
    });
  } catch (error) {
    console.error(
      "[admin/analytics/attribution] Database query failed:",
      error
    );
    return NextResponse.json(
      { error: "Failed to retrieve attribution records" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/admin/analytics/attribution
 * Operator-only: lists campaign attribution records.
 * Rejects anonymous visitors (401) and normal free/pro users (403).
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  return handleGetAttribution(req);
}
