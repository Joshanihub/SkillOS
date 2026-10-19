import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAggregatedOrgUsage } from "@/lib/aggregated-stats";

export const dynamic = "force-dynamic";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * GET /api/orgs/[orgId]/usage
 * Returns aggregated cross-organization metrics with dedicated tenant-level cache keys:
 * stats:org-usage:${orgId}:${todayISO}
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { orgId } = await params;

  // Verify caller membership in the target organization
  const membership = await prisma.orgMembership.findUnique({
    where: {
      userId_orgId: {
        userId: session.user.id,
        orgId,
      },
    },
    include: {
      org: {
        select: { plan: true },
      },
    },
  });

  if (!membership && session.user.role !== "platform_owner") {
    return errorResponse(
      403,
      "You do not have permission to view usage for this organization.",
      "FORBIDDEN"
    );
  }

  try {
    const stats = await getAggregatedOrgUsage(orgId, membership?.org.plan ?? "team");
    return NextResponse.json({ success: true, stats });
  } catch (error) {
    console.error("[api/orgs/usage] Failed to load aggregated org usage:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to compute organization usage", "INTERNAL_SERVER_ERROR");
  }
}
