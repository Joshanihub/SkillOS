import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { inngest } from "@/lib/inngest/client";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ workflowId: string; runId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isWorkflowExecutionEnabled()) {
    return NextResponse.json({ error: "Workflow execution is not enabled in this environment" }, { status: 503 });
  }
  const { workflowId, runId } = await params;

  const run = await prisma.workflowRun.findFirst({
    where: { id: runId, workflowId, workflow: { userId: session.user.id } },
    select: { id: true, status: true },
  });
  if (!run) return NextResponse.json({ error: "Workflow run not found" }, { status: 404 });
  if (run.status !== "awaiting_approval") return NextResponse.json({ error: "Only runs awaiting approval can be approved" }, { status: 409 });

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
