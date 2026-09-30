import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function parseToolList(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((tool): tool is string => typeof tool === "string") : [];
  } catch {
    return [];
  }
}

/** Lists only admin-approved, security-scanned community MCP servers. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const limit = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("limit")) || 20));

  const listings = await prisma.mcpServerListing.findMany({
    where: {
      status: "approved",
      scanResult: "pass",
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { description: { contains: query, mode: "insensitive" } },
              { toolList: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ trustScore: "desc" }, { installCount: "desc" }, { name: "asc" }],
    take: limit,
    select: {
      id: true,
      name: true,
      description: true,
      repositoryUrl: true,
      installCommand: true,
      toolList: true,
      trustScore: true,
      installCount: true,
      createdAt: true,
    },
  });

  return NextResponse.json({
    type: "mcp_server_results",
    query: query || null,
    listings: listings.map((listing) => ({
      ...listing,
      type: "mcp_server",
      toolList: parseToolList(listing.toolList),
      securityScan: "PASS",
      createdAt: listing.createdAt.toISOString(),
    })),
  });
}
