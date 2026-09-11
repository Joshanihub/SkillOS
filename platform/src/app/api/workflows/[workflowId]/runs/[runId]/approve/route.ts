import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { inngest } from "@/lib/inngest/client";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ workflowId: string; runId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }
  const { workflowId, runId } = await params;

  const run = await prisma.workflowRun.findFirst({
    where: { id: runId, workflowId, workflow: { userId: session.user.id } },
    select: { id: true, status: true },
  });
  if (!run) {
    return errorResponse(404, "Workflow run not found", "NOT_FOUND");
  }
  if (run.status !== "awaiting_approval") {
    return errorResponse(409, "Only runs awaiting approval can be approved", "INVALID_STATE");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const workflowRun = await tx.workflowRun.update({ where: { id: run.id }, data: { status: "queued" } });
    await tx.workflowEvent.create({ data: { runId: run.id, type: "approved", message: "Run approved and queued for a future executor." } });
    return workflowRun;
  });

  await inngest.send({
    name: "workflow/run.queued",
    data: { runId: updated.id },
  }).catch((err) => {
    console.warn(`[Inngest] Failed to dispatch workflow/run.queued for approved run=${updated.id}:`, err);
  });

  return NextResponse.json({ run: updated });
}
