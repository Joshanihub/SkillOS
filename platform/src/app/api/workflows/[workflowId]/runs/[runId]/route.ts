import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateApiKey } from "@/lib/entitlements";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * GET /api/workflows/[workflowId]/runs/[runId]
 *
 * Retrieves the live status, step events, error logs, and output payload
 * for a specific workflow execution.
 *
 * Auth: Session cookie (dashboard) or Bearer API key (MCP/CLI).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ workflowId: string; runId: string }> },
) {
  const { workflowId, runId } = await params;

  let callerId: string | null = null;
  let isAdmin = false;

  const session = await auth();
  if (session?.user?.id) {
    callerId = session.user.id;
    isAdmin = session.user.role === "platform_owner";
  } else {
    const authHeader = req.headers.get("authorization");
    const rawKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (rawKey) {
      const keyResult = await validateApiKey(rawKey).catch(() => null);
      if (keyResult?.valid && keyResult.userId) {
        callerId = keyResult.userId;
        isAdmin = keyResult.role === "platform_owner";
      }
    }
  }

  if (!callerId) {
    return errorResponse(401, "Authentication required", "UNAUTHORIZED");
  }

  const run = await prisma.workflowRun.findFirst({
    where: {
      id: runId,
      workflowId,
      ...(isAdmin ? {} : { workflow: { userId: callerId } }),
    },
    include: {
      events: { orderBy: { createdAt: "asc" } },
      workflow: {
        select: {
          id: true,
          name: true,
          status: true,
          requiresApproval: true,
        },
      },
    },
  });

  if (!run) {
    return errorResponse(404, "Workflow run not found", "NOT_FOUND");
  }

  let parsedInput: Record<string, unknown> = {};
  let parsedOutput: Record<string, unknown> | null = null;

  try {
    parsedInput = run.input ? (JSON.parse(run.input) as Record<string, unknown>) : {};
  } catch {
    parsedInput = {};
  }

  try {
    parsedOutput = run.output ? (JSON.parse(run.output) as Record<string, unknown>) : null;
  } catch {
    parsedOutput = null;
  }

  return NextResponse.json({
    run: {
      id: run.id,
      workflowId: run.workflowId,
      status: run.status,
      input: parsedInput,
      output: parsedOutput,
      error: run.error,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      createdAt: run.createdAt,
      events: run.events,
      workflow: run.workflow,
    },
  });
}
