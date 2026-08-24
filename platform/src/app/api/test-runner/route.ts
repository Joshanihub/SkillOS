import { NextResponse } from 'next/server';
import { processQueuedWorkflowRuns } from '@/lib/workflow-executor';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const originalWrite = process.stderr.write;
  let logs = "";
  process.stderr.write = function(chunk: any, ...args: any[]) {
    logs += chunk.toString();
    return originalWrite.apply(process.stderr, [chunk, ...args] as any);
  };
  try {
    const user = await prisma.user.findFirst();
    if (!user) return NextResponse.json({ error: "No user found" }, { status: 400 });

    const workflow = await prisma.workflow.create({
      data: {
        userId: user.id,
        name: "Test Workflow",
        triggerType: "manual",
        definition: JSON.stringify({ skills: ["system-info", "weather"] })
      }
    });

    const run = await prisma.workflowRun.create({
      data: {
        workflowId: workflow.id,
        status: "queued"
      }
    });

    const results = await processQueuedWorkflowRuns(1);
    const dbRun = await prisma.workflowRun.findUnique({ where: { id: run.id } });
    
    process.stderr.write = originalWrite;
    return NextResponse.json({ runId: run.id, results, dbRun, logs });
  } catch (error) {
    process.stderr.write = originalWrite;
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
