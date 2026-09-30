/**
 * SkillOS Agent Execution Background Job
 *
 * Inngest function for executing agent workflows in the background.
 * Handles long-running executions with automatic retries, cancellation support,
 * and pause/resume via status polling.
 */

import { inngest } from "@/lib/inngest/client";
import { executeAgentWorkflow } from "@/lib/agent-executor";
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
  async ({ event, step }) => {
    const { executionId, agentSeatId, skillName, input, config } = event.data;

    // Check if execution was cancelled before starting
    const execution = await prisma.agentExecution.findUnique({
      where: { id: executionId },
      select: { status: true },
    });

    if (execution?.status === "terminated") {
      return { status: "cancelled", message: "Execution was terminated before starting" };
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
    const finalExecution = await prisma.agentExecution.findUnique({
      where: { id: executionId },
      select: { status: true, output: true },
    });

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
