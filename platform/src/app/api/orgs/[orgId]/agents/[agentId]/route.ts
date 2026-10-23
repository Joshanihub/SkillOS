import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { AgentCoordinatorError, setAgentSeatStatus } from "@/lib/agent-coordinator";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const UpdateAgentSeatSchema = z.object({ status: z.enum(["active", "archived"]) }).strict();

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

/** PATCH /api/orgs/[orgId]/agents/[agentId] archives or restores a seat. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string; agentId: string }> },
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return errorResponse(401, "Unauthorized", "UNAUTHORIZED");

  const { orgId, agentId } = await params;
  let membership;
  try {
    membership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { role: true, joinedAt: true },
    });
  } catch (error) {
    console.error("[org-agent-seat] membership check failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return errorResponse(503, "Organization access could not be verified. Try again shortly.", "ORGANIZATION_ACCESS_UNAVAILABLE");
  }
  if (!membership?.joinedAt || (membership.role !== "owner" && membership.role !== "admin")) {
    return errorResponse(403, "Only a joined organization owner or admin can change an agent seat.", "FORBIDDEN");
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = UpdateAgentSeatSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "Provide status 'active' or 'archived'.", "VALIDATION_ERROR");

  try {
    const scopedSeat = await prisma.agentSeat.findFirst({ where: { id: agentId, orgId }, select: { id: true } });
    if (!scopedSeat) return errorResponse(404, "Agent seat not found.", "SEAT_NOT_FOUND");
    const seat = await setAgentSeatStatus(agentId, session.user.id, parsed.data.status);
    return NextResponse.json({ agent: { id: seat.id, status: seat.status } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AgentCoordinatorError) {
      const status = error.code === "SEAT_NOT_FOUND" ? 404 : error.code === "SEAT_HAS_RUNNING_EXECUTIONS" ? 409 : 503;
      return errorResponse(status, error.message, error.code);
    }
    console.error("[org-agent-seat] status update failed", { errorType: error instanceof Error ? error.name : "unknown", orgId, agentId });
    return errorResponse(503, "Agent seat status could not be updated.", "AGENT_SEAT_UPDATE_FAILED");
  }
}
