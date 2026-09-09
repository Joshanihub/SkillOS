import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { inngest } from "@/lib/inngest/client";

const RunSchema = z.object({ input: z.record(z.string(), z.unknown()).default({}) });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ workflowId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { workflowId } = await params;

  const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: session.user.id } });
  if (!workflow) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

  const runs = await prisma.workflowRun.findMany({
    where: { workflowId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  return NextResponse.json({ runs });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ workflowId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isWorkflowExecutionEnabled()) {
    return NextResponse.json({ error: "Workflow execution is not enabled in this environment" }, { status: 503 });
  }
  const { workflowId } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = RunSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid run input" }, { status: 400 });

  const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: session.user.id } });
  if (!workflow) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  if (workflow.status !== "ready") return NextResponse.json({ error: "Workflow is not ready to run" }, { status: 409 });

  const status = workflow.requiresApproval ? "awaiting_approval" : "queued";
  const run = await prisma.workflowRun.create({
    data: {
      workflowId,
      initiatedBy: session.user.id,
      status,
      input: JSON.stringify(parsed.data.input),
      events: { create: { type: status === "queued" ? "queued" : "approval_requested", message: status === "queued" ? "Run queued for a future executor." : "Approval is required before this run can execute." } },
    },
    include: { events: true },
  });

  if (status === "queued") {
    await inngest.send({
      name: "workflow/run.queued",
      data: { runId: run.id },
    }).catch((err) => {
      console.warn(`[Inngest] Failed to dispatch workflow/run.queued for run=${run.id}:`, err);
    });
  }

  return NextResponse.json({ run }, { status: 201 });
}
