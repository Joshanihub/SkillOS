/**
 * SkillOS Agent Execution Background Job
 *
 * Inngest function for executing agent workflows in the background.
 * Handles long-running executions with automatic retries and explicit
 * pause/terminate state transitions at provider-call boundaries.
 */

import { inngest } from "@/lib/inngest/client";
import { executeAgentWorkflow } from "@/lib/agent-executor";
import { getInterruptedAgentExecutionRecoveryStatus, isAgentExecutionClaimable, isAgentExecutionManualRetryBlocked } from "@/lib/agent-execution-lifecycle";
import { prisma } from "@/lib/prisma";
import { readAgentResponseCheckpoint } from "@/lib/agent-execution-checkpoint";

export const agentExecutionJob = inngest.createFunction(
  {
    id: "agent-execution",
    name: "Execute Agent Workflow",
    retries: 2,
    triggers: [{ event: "agent/execution.start" }],
  },
  async ({ event, step, attempt }) => {
    const { executionId, agentSeatId, skillName, input, config } = event.data;

    // Check whether a prior control request or terminal state prevents a new run.
    const execution = await prisma.agentExecution.findUnique({
      where: { id: executionId },
      select: { status: true, metadata: true, output: true },
    });

    if (!execution) {
      return { status: "not_found", skipped: true };
    }

    if (isAgentExecutionManualRetryBlocked(execution.metadata)) {
      return { executionId, status: execution.status, skipped: true, manualReviewRequired: true };
    }

    const responseCheckpoint = readAgentResponseCheckpoint(execution.metadata, execution.output);
    const recoveryStatus = getInterruptedAgentExecutionRecoveryStatus(
      execution.status,
      attempt,
      responseCheckpoint.kind === "valid",
    );
    if (recoveryStatus) {
      const metadata = execution.metadata && typeof execution.metadata === "object" && !Array.isArray(execution.metadata)
        ? execution.metadata as Record<string, unknown>
        : {};
      const recoveryMetadata = recoveryStatus === "failed"
        ? { ...metadata, errorCode: "WORKER_INTERRUPTED" }
        : recoveryStatus === "paused"
          ? { ...metadata, pauseAcknowledgedAt: new Date().toISOString() }
          : metadata;
      const recoveryReason = recoveryStatus === "paused"
        ? responseCheckpoint.kind === "valid"
          ? "Worker restarted after a provider response was checkpointed. Resume will finalize it without another model call."
          : "Pause acknowledged after worker restart. The previous provider call may have completed, but its response was not checkpointed; resume will invoke the provider again."
        : recoveryStatus === "failed"
          ? "Worker restarted before completion. Start a new run; the previous model call may already have completed."
          : "Termination acknowledged after worker restart.";
      const recovered = await prisma.agentExecution.updateMany({
        where: { id: executionId, status: execution.status },
        data: {
          status: recoveryStatus,
          completedAt: recoveryStatus === "paused" ? null : new Date(),
          pausedReason: recoveryReason,
          metadata: recoveryMetadata as any,
        },
      });

      if (recovered.count > 0) {
        return {
          executionId,
          status: recoveryStatus,
          recovered: true,
          ...(recoveryStatus === "failed" ? { requiresManualRetry: true } : {}),
        };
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
