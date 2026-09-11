import { NextRequest, NextResponse } from "next/server";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function POST(request: NextRequest) {
  const secret = process.env.WORKER_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }
  const { processQueuedWorkflowRuns } = await import("@/lib/workflow-executor");
  const results = await processQueuedWorkflowRuns();
  return NextResponse.json({ processed: results.length, results });
}
