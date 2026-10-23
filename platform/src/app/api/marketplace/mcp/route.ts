import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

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
  const requestId = request.headers.get("x-request-id")?.trim() || crypto.randomUUID();
  const parsed = z.object({
    q: z.string().trim().max(200).optional().default(""),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  }).safeParse({
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid marketplace query.", code: "INVALID_QUERY", details: parsed.error.flatten(), requestId },
      { status: 400, headers: { "x-request-id": requestId } },
    );
  }
  const { q: query, limit } = parsed.data;

  try {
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
      orderBy: [{ name: "asc" }],
      take: limit,
      select: {
        id: true,
        name: true,
        description: true,
        repositoryUrl: true,
        installCommand: true,
        toolList: true,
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
      requestId,
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    console.error("[marketplace/mcp] Listing query failed", {
      requestId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "MCP marketplace listings are temporarily unavailable.", code: "MARKETPLACE_UNAVAILABLE", requestId },
      { status: 503, headers: { "x-request-id": requestId } },
    );
  }
}
