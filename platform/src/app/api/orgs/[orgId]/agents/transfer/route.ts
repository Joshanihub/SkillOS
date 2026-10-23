import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const transferAgentSchema = z.object({
  agentMembershipId: z.string().trim().min(1),
  targetUserId: z.string().trim().min(1),
  notes: z.string().trim().max(500).optional(),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * POST /api/orgs/[orgId]/agents/transfer
 * Transfers an autonomous agent's assigned workflows and responsibilities
 * directly to a human team member.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { orgId } = await params;

  try {
    // 1. Verify caller authorization (owner or admin)
    const callerMembership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { id: true, role: true, joinedAt: true },
    });

    if (!callerMembership?.joinedAt || (callerMembership.role !== "owner" && callerMembership.role !== "admin")) {
      return errorResponse(
        403,
        "Only team owners or administrators can transfer agent responsibilities.",
        "FORBIDDEN"
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = transferAgentSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(
        422,
        parsed.error.issues[0]?.message ?? "Invalid transfer payload.",
        "VALIDATION_ERROR"
      );
    }

    const { agentMembershipId, targetUserId, notes } = parsed.data;

    // 2. Validate agent membership
    const agentMembership = await prisma.orgMembership.findUnique({
      where: { id: agentMembershipId },
        include: { user: { select: { id: true, name: true, email: true } } },
    });

    if (!agentMembership || agentMembership.orgId !== orgId || agentMembership.role !== "agent" || !agentMembership.joinedAt) {
      return errorResponse(404, "Agent membership not found in this organization.", "NOT_FOUND");
    }

    // 3. Validate target human user membership
    const targetMembership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: targetUserId, orgId } },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    if (!targetMembership?.joinedAt || targetMembership.role === "agent" || targetMembership.userId === agentMembership.userId) {
      return errorResponse(404, "Target team member not found in this organization.", "NOT_FOUND");
    }

    // Only workflow ownership records move. Agent execution history and active
    // jobs remain attached to the legacy identity and are not transferred.
    const updatedWorkflows = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.workflow.updateMany({
        where: { userId: agentMembership.userId, orgId },
        data: { userId: targetUserId },
      });
      await transaction.organizationAuditEvent.create({
        data: {
          orgId,
          actorUserId: session.user.id,
          action: "organization.workflow_ownership_transferred",
          targetType: "legacy_agent_membership",
          targetId: agentMembership.id,
          details: {
            workflowCount: changed.count,
            fromUserId: agentMembership.userId,
            toUserId: targetUserId,
            notes: notes ?? null,
            executionHistoryTransferred: false,
            activeJobsTransferred: false,
          },
        },
      });
      return changed;
    });

    return NextResponse.json({
      success: true,
      transferredWorkflowsCount: updatedWorkflows.count,
      agentName: agentMembership.user.name,
      transferredTo: {
        id: targetMembership.userId,
        name: targetMembership.user.name ?? "Team Member",
        email: targetMembership.user.email,
      },
      message: `Reassigned ${updatedWorkflows.count} organization workflow record(s) to ${targetMembership.user.name ?? targetMembership.user.email}. Agent execution history, active jobs, and credentials were not transferred.`,
    });
  } catch (error) {
    console.error("[org-agents-transfer-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to complete agent handoff.", "INTERNAL_ERROR");
  }
}
