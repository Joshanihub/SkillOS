import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  createAgentExecutionControlPatchHandler,
} from "@/lib/agent-execution-control-route";
import {
  AgentCoordinatorError,
  pauseExecution,
  resumeExecution,
  terminateExecution,
} from "@/lib/agent-coordinator";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const handlePatch = createAgentExecutionControlPatchHandler({
  authenticate: () => auth(),
  findMembership: (userId, orgId) => prisma.orgMembership.findUnique({
    where: { userId_orgId: { userId, orgId } },
    select: { role: true, joinedAt: true },
  }),
  findSeat: (agentId, orgId) => prisma.agentSeat.findFirst({
    where: { id: agentId, orgId },
    select: { id: true, userId: true, orgId: true },
  }),
  findExecution: async (executionId, agentId) => prisma.agentExecution.findFirst({
    where: { id: executionId, agentId },
    select: { id: true, status: true },
  }),
  createAuditEvent: async (data) => prisma.organizationAuditEvent.create({ data }),
  updateAuditEvent: async (id, data) => {
    await prisma.organizationAuditEvent.update({ where: { id }, data });
  },
  pauseExecution,
  resumeExecution,
  terminateExecution,
  logError: (event, details) => console.error(`[org-agent-execution] ${event}`, details),
});

/** PATCH /api/orgs/[orgId]/agents/[agentId]/executions/[executionId] */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; agentId: string; executionId: string }> },
): Promise<NextResponse> {
  return handlePatch(request, context);
}
