import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revokeWorkflowApproval } from "@/lib/workflow-approval";
import { cancelWorkflowRunsBeforePause } from "@/lib/workflow-lifecycle";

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

    // Transfer only after all cancellable work has been stopped. A prior owner
    // must never leave behind a reusable approval stamp or active execution.
    const updatedWorkflows = await prisma.$transaction(async (transaction) => {
      const workflows = await transaction.workflow.findMany({
        where: { userId: agentMembership.userId, orgId },
        select: { id: true, definition: true },
      });
      const workflowIds = workflows.map((workflow) => workflow.id);
      const finalizingRuns = workflowIds.length === 0
        ? 0
        : await transaction.workflowRun.count({
          where: { workflowId: { in: workflowIds }, status: "finalizing" },
        });
      if (finalizingRuns > 0) {
        return { state: "finalizing" as const, workflowCount: workflows.length, cancelledRuns: 0, finalizingRuns };
      }

      let changedCount = 0;
      let cancelledRuns = 0;
      for (const workflow of workflows) {
        const changed = await transaction.workflow.updateMany({
          where: {
            id: workflow.id,
            userId: agentMembership.userId,
            orgId,
            definition: workflow.definition,
          },
          data: {
            userId: targetUserId,
            definition: revokeWorkflowApproval(workflow.definition),
          },
        });
        if (changed.count !== 1) {
          throw new Error("WORKFLOW_TRANSFER_CONFLICT");
        }
        changedCount += changed.count;
        const cancellation = await cancelWorkflowRunsBeforePause(
          transaction,
          workflow.id,
          "Workflow ownership changed. This run was cancelled and must be reviewed by its new owner.",
        );
        cancelledRuns += cancellation.cancelledCount;
      }
      await transaction.organizationAuditEvent.create({
        data: {
          orgId,
          actorUserId: session.user.id,
          action: "organization.workflow_ownership_transferred",
          targetType: "legacy_agent_membership",
          targetId: agentMembership.id,
          details: {
            workflowCount: changedCount,
            fromUserId: agentMembership.userId,
            toUserId: targetUserId,
            notes: notes ?? null,
            executionHistoryTransferred: false,
            cancelledRuns,
            approvalsRevoked: changedCount,
          },
        },
      });
      return { state: "transferred" as const, workflowCount: changedCount, cancelledRuns, finalizingRuns: 0 };
    });

    if (updatedWorkflows.state === "finalizing") {
      return errorResponse(
        409,
        `Cannot transfer responsibility while ${updatedWorkflows.finalizingRuns} workflow run(s) are finalizing. Wait for delivery to finish, then retry.`,
        "WORKFLOW_FINALIZATION_IN_PROGRESS",
      );
    }

    return NextResponse.json({
      success: true,
      transferredWorkflowsCount: updatedWorkflows.workflowCount,
      cancelledRuns: updatedWorkflows.cancelledRuns,
      agentName: agentMembership.user.name,
      transferredTo: {
        id: targetMembership.userId,
        name: targetMembership.user.name ?? "Team Member",
        email: targetMembership.user.email,
      },
      message: `Reassigned ${updatedWorkflows.workflowCount} organization workflow record(s) to ${targetMembership.user.name ?? targetMembership.user.email}. Existing approvals were revoked and ${updatedWorkflows.cancelledRuns} active or pending run(s) were cancelled.`,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "WORKFLOW_TRANSFER_CONFLICT") {
      return errorResponse(409, "A workflow changed while responsibilities were being transferred. Refresh and retry.", "WORKFLOW_CHANGED");
    }
    console.error("[org-agents-transfer-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to complete agent handoff.", "INTERNAL_ERROR");
  }
}
