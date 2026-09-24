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
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { orgId } = await params;

  try {
    // 1. Verify caller authorization (owner or admin)
    const callerMembership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
    });

    if (!callerMembership || (callerMembership.role !== "owner" && callerMembership.role !== "admin")) {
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
      include: { user: true },
    });

    if (!agentMembership || agentMembership.orgId !== orgId) {
      return errorResponse(404, "Agent membership not found in this organization.", "NOT_FOUND");
    }

    // 3. Validate target human user membership
    const targetMembership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: targetUserId, orgId } },
      include: { user: true },
    });

    if (!targetMembership) {
      return errorResponse(404, "Target team member not found in this organization.", "NOT_FOUND");
    }

    // 4. Reassign workflows owned by the agent to the human team member
    const updatedWorkflows = await prisma.workflow.updateMany({
      where: {
        userId: agentMembership.userId,
        orgId,
      },
      data: {
        userId: targetUserId,
      },
    });

    // 5. Update agent bio / handover record to preserve auditability
    await prisma.user.update({
      where: { id: agentMembership.userId },
      data: {
        bio: `Transferred to ${targetMembership.user.name ?? targetMembership.user.email} on ${new Date().toLocaleDateString()}${notes ? `. Notes: ${notes}` : ""}`,
      },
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
      message: `Successfully transferred ${updatedWorkflows.count} workflow(s) and operational duties from ${agentMembership.user.name} to ${targetMembership.user.name ?? targetMembership.user.email}.`,
    });
  } catch (error) {
    console.error("[org-agents-transfer-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to complete agent handoff.", "INTERNAL_ERROR");
  }
}
