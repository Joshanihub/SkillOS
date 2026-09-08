import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { matchesGitHubSignature } from "@/lib/workflow-signature";

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!matchesGitHubSignature(raw, process.env.GITHUB_WEBHOOK_SECRET, request.headers.get("x-hub-signature-256"))) return NextResponse.json({ error: "Invalid GitHub signature." }, { status: 401 });
  if (!isWorkflowExecutionEnabled()) return NextResponse.json({ error: "Workflow execution is not enabled in this environment" }, { status: 503 });
  const deliveryId = request.headers.get("x-github-delivery");
  const eventType = request.headers.get("x-github-event");
  if (!deliveryId || !eventType) return NextResponse.json({ error: "Missing GitHub delivery metadata." }, { status: 400 });
  const workflows = await prisma.workflow.findMany({ where: { status: "ready", triggerType: eventType === "issues" ? "github_issue" : "pull_request" } });
  const payloadHash = createHash("sha256").update(raw).digest("hex");
  let created = 0;
  for (const workflow of workflows) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.workflowInboundEvent.create({ data: { workflowId: workflow.id, deliveryId: `${deliveryId}:${workflow.id}`, eventType, payloadHash } });
        await tx.workflowRun.create({ data: { workflowId: workflow.id, status: "awaiting_approval", input: raw, events: { create: { type: "approval_requested", message: "GitHub event received. Review and approve before delivery." } } } });
      });
      created += 1;
    } catch {
      // Unique delivery IDs make webhook replay idempotent.
    }
  }
  return NextResponse.json({ accepted: true, workflowsQueued: created }, { status: 202 });
}
