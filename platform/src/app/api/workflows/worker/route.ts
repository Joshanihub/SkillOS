import { NextRequest, NextResponse } from "next/server";
import { processQueuedWorkflowRuns } from "@/lib/workflow-executor";

export async function POST(request: NextRequest) {
  const secret = process.env.WORKER_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const results = await processQueuedWorkflowRuns();
  return NextResponse.json({ processed: results.length, results });
}
