import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateApiKey } from "@/lib/entitlements";
import { createWorkflowApprovalDefinition, revokeWorkflowApproval } from "@/lib/workflow-approval";

const ApproveSchema = z.object({
  reason: z.string().trim().min(10).max(500).optional(),
  approved: z.boolean().default(true),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * POST /api/workflows/[workflowId]/approve
 *
 * Clears (or reinstates) the approval gate on a workflow so it can be
 * triggered by workflow_trigger (MCP) or the Run button in the UI.
 *
 * Auth: session cookie (UI) OR Bearer API key (MCP / external callers).
 * The authenticated caller must own the workflow.
 *
 * Body: { approved?: boolean, reason?: string }
 * - approved defaults to true (grant approval)
 * - Set approved: false to revoke a previously granted approval
 *
 * The `requiresApproval` flag remains intact. Approval is bound to the exact
 * executable definition, trigger type, and approval policy; changing any of
 * those inputs invalidates this workflow-level MCP pre-approval.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> },
) {
  const { workflowId } = await params;

  // ── Auth: session or API key ──────────────────────────────────────────────
  let callerId: string | null = null;
  let callerLabel: string = "unknown";

  const session = await auth();
  if (session?.user?.id) {
    callerId = session.user.id;
    callerLabel = session.user.email ?? session.user.id;
  } else {
    // Try API key bearer
    const authHeader = req.headers.get("authorization");
    const rawKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    if (rawKey) {
      try {
        const keyResult = await validateApiKey(rawKey);
        if (keyResult.valid && keyResult.userId) {
          callerId = keyResult.userId;
          callerLabel = `api-key:${keyResult.userId}`;
        } else {
          return errorResponse(401, "Invalid or expired API key.", "UNAUTHORIZED");
        }
      } catch {
        return errorResponse(401, "Invalid or expired API key.", "UNAUTHORIZED");
      }
    }
  }

  if (!callerId) {
    return errorResponse(401, "Authentication required.", "UNAUTHORIZED");
  }

  // ── Parse body ────────────────────────────────────────────────────────────
  const rawBody = await req.text();
  let body: unknown = {};
  if (rawBody.trim()) {
    try {
      body = JSON.parse(rawBody) as unknown;
    } catch {
      return errorResponse(400, "Request body must be valid JSON.", "INVALID_JSON");
    }
  }
  const parsed = ApproveSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      400,
      parsed.error.issues[0]?.message ?? "Invalid approval payload.",
      "VALIDATION_ERROR",
    );
  }
  const { approved, reason } = parsed.data;

  // ── Load + own-check ──────────────────────────────────────────────────────
  let workflow: Awaited<ReturnType<typeof prisma.workflow.findFirst>>;
  try {
    workflow = await prisma.workflow.findFirst({
      where: { id: workflowId, userId: callerId },
    });
  } catch {
    return errorResponse(503, "Workflow storage is temporarily unavailable.", "STORAGE_UNAVAILABLE");
  }

  if (!workflow) {
    return errorResponse(404, "Workflow not found or access denied.", "NOT_FOUND");
  }
  if (workflow.status === "archived") {
    return errorResponse(409, "Archived workflows cannot be approved. Restore the workflow before approving it.", "WORKFLOW_ARCHIVED");
  }

  if (!workflow.requiresApproval) {
    return errorResponse(
      409,
      "This workflow does not have an approval gate — no approval action required.",
      "NO_APPROVAL_GATE",
    );
  }

  // ── Stamp approval into definition JSON ───────────────────────────────────
  const now = new Date().toISOString();
  const definition = approved
    ? createWorkflowApprovalDefinition(workflow.definition, workflow, {
        approvedAt: now,
        approvedBy: callerLabel,
        reason: reason ?? null,
      })
    : revokeWorkflowApproval(workflow.definition);
  if (!definition) return errorResponse(409, "Workflow definition is invalid JSON and cannot be approved. Repair it before approving.", "INVALID_WORKFLOW_DEFINITION");

  // ── Persist ───────────────────────────────────────────────────────────────
  try {
    const updated = await prisma.workflow.updateMany({
      where: { id: workflowId, userId: callerId, definition: workflow.definition },
      data: {
        definition,
        // Mark workflow as ready when approved, back to draft when revoked
        status: approved ? "ready" : "draft",
      },
    });

    if (updated.count === 0) {
      return errorResponse(409, "Workflow changed while approval was being recorded. Refresh and review the current definition.", "WORKFLOW_CHANGED");
    }
  } catch {
    return errorResponse(503, "Workflow storage is temporarily unavailable.", "STORAGE_UNAVAILABLE");
  }

  return NextResponse.json({
    success: true,
    workflowId,
    approved,
    approvedAt: approved ? now : null,
    approvedBy: approved ? callerLabel : null,
    reason: approved ? (reason ?? null) : null,
    message: approved
      ? "Approval recorded. The workflow may now be triggered via workflow_trigger."
      : "Approval revoked. The workflow requires re-approval before it can run.",
  });
}
