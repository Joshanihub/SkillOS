import { NextRequest, NextResponse } from "next/server";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";

export async function POST(request: NextRequest) {
  const secret = process.env.WORKER_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isWorkflowExecutionEnabled()) return NextResponse.json({ error: "Workflow execution is not enabled in this environment" }, { status: 503 });
  const { processQueuedWorkflowRuns } = await import("@/lib/workflow-executor");
  const results = await processQueuedWorkflowRuns();
  return NextResponse.json({ processed: results.length, results });
}
