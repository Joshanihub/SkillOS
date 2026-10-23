import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function response(status: number, payload: Record<string, unknown>): NextResponse {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": status === 200 ? "private, no-store" : "no-store" } });
}

/** GET /api/orgs/[orgId]/audit-events returns the last 50 organization events to joined members. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orgId: string }> },
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return response(401, { error: "Unauthorized", code: "UNAUTHORIZED" });

  const { orgId } = await params;
  try {
    const membership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { joinedAt: true },
    });
    if (!membership?.joinedAt) return response(403, { error: "Access denied to this organization.", code: "FORBIDDEN" });

    const events = await prisma.organizationAuditEvent.findMany({
      where: { orgId },
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return response(200, { events: events.map((event) => ({
      id: event.id,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId,
      details: event.details,
      actor: event.actor?.name ?? event.actor?.email ?? "Former organization member",
      createdAt: event.createdAt.toISOString(),
    })) });
  } catch (error) {
    console.error("[organization-audit-events] lookup failed", { errorType: error instanceof Error ? error.name : "unknown", orgId });
    return response(503, { error: "Organization audit history is temporarily unavailable.", code: "AUDIT_HISTORY_UNAVAILABLE" });
  }
}
