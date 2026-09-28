import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const UpdateWorkflowSchema = z.object({
  name: z.string().trim().min(3).max(96).optional(),
  description: z.string().trim().max(500).optional(),
  status: z.enum(["draft", "ready", "active", "paused", "archived"]).optional(),
  triggerType: z.enum([
    "manual",
    "github_issue",
    "pull_request",
    "research_request",
    "webhook",
    "scheduled_cron",
    "custom_event",
  ]).optional(),
  skillName: z.string().trim().min(2).max(128).optional(),
  outcome: z.string().trim().min(3).max(500).optional(),
  requiresApproval: z.boolean().optional(),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { workflowId } = await params;
  try {
    const workflow = await prisma.workflow.findFirst({
      where: { id: workflowId, userId: session.user.id },
      include: {
        runs: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        _count: { select: { runs: true } },
      },
    });

    if (!workflow) {
      return errorResponse(404, "Workflow not found", "NOT_FOUND");
    }

    return NextResponse.json({ workflow });
  } catch (error) {
    console.error("[workflows] Error fetching workflow:", error);
    return errorResponse(500, "Failed to fetch workflow", "SERVER_ERROR");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { workflowId } = await params;
  const body = await req.json().catch(() => null);
  const parsed = UpdateWorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      400,
      parsed.error.issues[0]?.message ?? "Invalid workflow update payload",
      "VALIDATION_ERROR"
    );
  }

  const data = parsed.data;

  try {
    const existing = await prisma.workflow.findFirst({
      where: { id: workflowId, userId: session.user.id },
    });

    if (!existing) {
      return errorResponse(404, "Workflow not found", "NOT_FOUND");
    }

    // Merge definition if skillName or outcome provided
    let definition = existing.definition;
    if (data.skillName || data.outcome || data.triggerType) {
      try {
        const parsedDef = JSON.parse(existing.definition);
        if (data.skillName) parsedDef.skills = [data.skillName];
        if (data.outcome) parsedDef.outcome = data.outcome;
        if (data.triggerType) parsedDef.trigger = data.triggerType;
        definition = JSON.stringify(parsedDef);
      } catch {
        // preserve existing if parse fails
      }
    }

    const updated = await prisma.workflow.update({
      where: { id: workflowId },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.status ? { status: data.status } : {}),
        ...(data.triggerType ? { triggerType: data.triggerType } : {}),
        ...(data.requiresApproval !== undefined ? { requiresApproval: data.requiresApproval } : {}),
        definition,
      },
    });

    return NextResponse.json({ workflow: updated });
  } catch (error) {
    console.error("[workflows] Error updating workflow:", error);
    return errorResponse(500, "Failed to update workflow", "SERVER_ERROR");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { workflowId } = await params;

  try {
    const existing = await prisma.workflow.findFirst({
      where: { id: workflowId, userId: session.user.id },
    });

    if (!existing) {
      return errorResponse(404, "Workflow not found", "NOT_FOUND");
    }

    // Soft delete by updating status to archived
    await prisma.workflow.update({
      where: { id: workflowId },
      data: { status: "archived" },
    });

    return NextResponse.json({ success: true, id: workflowId });
  } catch (error) {
    console.error("[workflows] Error archiving workflow:", error);
    return errorResponse(500, "Failed to archive workflow", "SERVER_ERROR");
  }
}
