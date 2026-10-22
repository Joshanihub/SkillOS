/**
 * SkillOS Agent Execution Background Job
 *
 * Inngest function for executing agent workflows in the background.
 * Handles long-running executions with automatic retries, cancellation support,
 * and pause/resume via status polling.
 */

import { inngest } from "@/lib/inngest/client";
import { executeAgentWorkflow } from "@/lib/agent-executor";
import { isAgentExecutionClaimable, isInterruptedAgentExecutionRetry } from "@/lib/agent-execution-lifecycle";
import { prisma } from "@/lib/prisma";

export const agentExecutionJob = inngest.createFunction(
  {
    id: "agent-execution",
    name: "Execute Agent Workflow",
    retries: 2,
    cancelOn: [
      {
        event: "agent/execution.cancel",
        match: "data.executionId",
      },
    ],
    triggers: [{ event: "agent/execution.start" }],
  },
  async ({ event, step, attempt }) => {
    const { executionId, agentSeatId, skillName, input, config } = event.data;

    // Check if execution was cancelled before starting
    const execution = await prisma.agentExecution.findUnique({
      where: { id: executionId },
      select: { status: true },
    });

    if (!execution) {
      return { status: "not_found", skipped: true };
    }

    if (isInterruptedAgentExecutionRetry(execution.status, attempt)) {
      const recovered = await prisma.agentExecution.updateMany({
        where: { id: executionId, status: "running" },
        data: {
          status: "failed",
          completedAt: new Date(),
          pausedReason: "Worker restarted before completion. Start a new run; the previous model call may already have completed.",
          metadata: { errorCode: "WORKER_INTERRUPTED" },
        },
      });

      if (recovered.count > 0) {
        return { executionId, status: "failed", recovered: true, requiresManualRetry: true };
      }

      const latestExecution = await prisma.agentExecution.findUnique({
        where: { id: executionId },
        select: { status: true },
      });
      return { status: latestExecution?.status ?? "unknown", skipped: true };
    }

    if (!isAgentExecutionClaimable(execution.status)) {
      return { status: execution?.status ?? "not_found", skipped: true };
    }

    // Execute the agent workflow with step wrapping for durability
    await step.run("execute-agent-workflow", async () => {
      await executeAgentWorkflow({
        executionId,
        agentSeatId,
        skillName,
        input,
        config,
      });
    });

    // Get final status
    let finalExecution = await prisma.agentExecution.findUnique({
      where: { id: executionId },
      select: { status: true, output: true, metadata: true },
    });

    if (finalExecution?.status === "paused") {
      const metadata = finalExecution.metadata && typeof finalExecution.metadata === "object" && !Array.isArray(finalExecution.metadata)
        ? finalExecution.metadata as Record<string, unknown>
        : {};
      await prisma.agentExecution.updateMany({
        where: { id: executionId, status: "paused" },
        data: { metadata: { ...metadata, pauseAcknowledgedAt: new Date().toISOString() } as any },
      });
      finalExecution = await prisma.agentExecution.findUnique({
        where: { id: executionId },
        select: { status: true, output: true, metadata: true },
      });
    }

    return {
      executionId,
      status: finalExecution?.status || "unknown",
      hasOutput: !!finalExecution?.output,
    };
  }
);

/**
 * Helper function to cancel a running execution.
 * Sends cancellation event to Inngest.
 */
export async function cancelAgentExecution(executionId: string): Promise<void> {
  await inngest.send({
    name: "agent/execution.cancel",
    data: { executionId },
  });
}
