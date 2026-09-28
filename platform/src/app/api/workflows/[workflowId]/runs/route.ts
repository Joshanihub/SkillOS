import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { inngest } from "@/lib/inngest/client";
import { checkUserRunQuota } from "@/lib/workflow-executor";

const RunSchema = z.object({ input: z.record(z.string(), z.unknown()).default({}) });

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ workflowId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  const { workflowId } = await params;

  const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: session.user.id } });
  if (!workflow) {
    return errorResponse(404, "Workflow not found", "NOT_FOUND");
  }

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
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }
  const { workflowId } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = RunSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "Invalid run input", "INVALID_INPUT");
  }

  const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: session.user.id } });
  if (!workflow) {
    return errorResponse(404, "Workflow not found", "NOT_FOUND");
  }
  if (workflow.status === "archived") {
    return errorResponse(400, "Archived workflow cannot be run", "WORKFLOW_ARCHIVED");
  }
  if (workflow.status === "draft") {
    await prisma.workflow.update({
      where: { id: workflowId },
      data: { status: "ready" },
    });
  }

  // Daily per-user run quota guard — prevents queue flooding under normal plan limits
  const quota = await checkUserRunQuota(session.user.id);
  if (!quota.allowed) {
    return errorResponse(429, quota.reason ?? "Daily run quota exceeded", "RUN_QUOTA_EXCEEDED");
  }

  const status = workflow.requiresApproval ? "awaiting_approval" : "queued";
  const run = await prisma.workflowRun.create({
    data: {
      workflowId,
      initiatedBy: session.user.id,
      status,
      input: JSON.stringify(parsed.data.input),
      events: {
        create: {
          type: status === "queued" ? "queued" : "approval_requested",
          message: status === "queued" ? "Run queued for a future executor." : "Approval is required before this run can execute.",
        },
      },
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
