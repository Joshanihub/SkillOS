/**
 * SkillOS Labs Inc Platform — Connectors Catalog API
 * GET /api/connectors
 *
 * Returns active connectors available across the platform.
 * If caller is authenticated, enriches each item with user's connection status.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const category = searchParams.get("category");
  const region = searchParams.get("region");

  const session = await auth().catch(() => null);
  const userId = session?.user?.id;

  try {
    const whereClause: Record<string, unknown> = {
      status: { not: "deprecated" },
    };

    if (category && category !== "All") {
      whereClause.category = category;
    }

    if (region && region !== "all") {
      whereClause.region = region;
    }

    const [connectors, userConnections] = await Promise.all([
      prisma.connector.findMany({
        where: whereClause,
        orderBy: [{ category: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          category: true,
          authType: true,
          status: true,
          region: true,
          logoUrl: true,
          docsUrl: true,
          oauthScopes: true,
        },
      }),
      userId
        ? prisma.userConnector.findMany({
          where: { userId, revokedAt: null },
          select: { connectorId: true, connectedAt: true, testedAt: true },
        })
        : Promise.resolve([]),
    ]);

    const connectionMap = new Map(
      userConnections.map((uc) => [uc.connectorId, uc])
    );

    const enriched = connectors.map((c) => {
      const conn = connectionMap.get(c.id);
      return {
        ...c,
        connected: Boolean(conn),
        connectedAt: conn?.connectedAt?.toISOString() ?? null,
        testedAt: conn?.testedAt?.toISOString() ?? null,
      };
    });

    return NextResponse.json({
      status: "ok",
      count: enriched.length,
      connectors: enriched,
    });
  } catch (error) {
    console.error("[api/connectors] Failed to fetch connectors:", error);
    return NextResponse.json(
      { error: "Failed to fetch connectors catalog", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
