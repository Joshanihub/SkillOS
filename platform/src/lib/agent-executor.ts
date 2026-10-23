/**
 * SkillOS Agent Executor
 *
 * Runtime engine for executing AI agents with skills from the registry.
 * Handles skill loading, one model invocation, pause/termination checks, and
 * error recovery. Execution output is stored when the provider call completes.
 *
 * This module is called by Inngest background jobs for long-running executions.
 */

import { prisma } from "@/lib/prisma";
import { getAllSkills, loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { AnthropicAdapter } from "@/lib/adapters/anthropic";
import { ModelProviderNotConfiguredError } from "@/lib/adapters";
import { AGENT_EXECUTION_CLAIMABLE_STATUSES } from "@/lib/agent-execution-lifecycle";
import { AGENT_EXECUTION_DATA_CLASSIFICATION, AgentExecutionPolicyError, validateAgentExecutionConfiguration } from "@/lib/agent-execution-policy";
import { getDurableKillSwitchStatus } from "@/lib/agent-passport/durable-kill-switch-store";

export class AgentExecutionError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "AgentExecutionError";
  }
}
export interface ExecuteAgentWorkflowParams {
  executionId: string;
  agentSeatId: string;
  skillName: string;
  input: Record<string, unknown>;
  config?: Record<string, unknown>;
}

interface ExecutionLog {
  timestamp: string;
  level: "info" | "warn" | "error" | "debug";
  message: string;
  metadata?: Record<string, unknown>;
}

function safeExecutionErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case "SKILL_NOT_FOUND":
      return "The assigned skill is not available in the registry.";
    case "SKILL_INVALID":
      return "The assigned skill artifact could not be loaded.";
    case "MODEL_PROVIDER_NOT_CONFIGURED":
      return "The Anthropic provider is not configured for agent execution.";
    case "INVALID_AGENT_CONFIGURATION":
      return "The agent configuration is invalid. Update its model settings before running again.";
    case "MODEL_INVOCATION_FAILED":
      return "The model provider call failed. Check provider availability and configuration before retrying.";
    case "KILL_SWITCH_ACTIVE":
      return "Execution was stopped by an active administrator emergency control.";
    case "KILL_SWITCH_CHECK_FAILED":
      return "Emergency control status could not be verified, so execution was stopped.";
    case "AGENT_SEAT_NOT_FOUND":
      return "The assigned agent is no longer available. Refresh the agent configuration and retry.";
    default:
      return "Agent execution failed. Review platform logs for the failure.";
  }
}

/**
 * Add a log entry to the execution record.
 */
async function addLog(
  executionId: string,
  level: ExecutionLog["level"],
  message: string,
  metadata?: Record<string, unknown>
): Promise<void> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    select: { logs: true },
  });

  if (!execution) return;

  const logs = (execution.logs as unknown as ExecutionLog[]) || [];
  logs.push({
    timestamp: new Date().toISOString(),
    level,
    message,
    metadata,
  });

  await prisma.agentExecution.update({
    where: { id: executionId },
    data: { logs: logs as any },
  });
}

/**
 * Check if execution should pause or terminate.
 * Returns current status from database.
 */
async function checkExecutionStatus(executionId: string): Promise<string> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    select: { status: true },
  });

  return execution?.status || "unknown";
}

/**
 * A provider request is one durable Inngest step and cannot be interrupted by
 * cancelOn. A worker therefore acknowledges lifecycle requests at the step
 * boundary, preserving truthful status until the active call has ended.
 */
async function finalizeExecutionControlRequest(executionId: string, status: string): Promise<boolean> {
  if (status === "pausing") {
    const changed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: "pausing" },
      data: { status: "paused", completedAt: null },
    });
    if (changed.count > 0) return true;
    const latestStatus = await checkExecutionStatus(executionId);
    return latestStatus === status ? false : finalizeExecutionControlRequest(executionId, latestStatus);
  }

  if (status === "terminating") {
    const changed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: "terminating" },
      data: { status: "terminated", completedAt: new Date() },
    });
    if (changed.count > 0) return true;
    const latestStatus = await checkExecutionStatus(executionId);
    return latestStatus === status ? false : finalizeExecutionControlRequest(executionId, latestStatus);
  }

  return status === "paused" || status === "terminated";
}

/**
 * Main agent executor.
 * Loads a verified skill, invokes one hosted model call, and records its output.
 */
export async function executeAgentWorkflow(
  params: ExecuteAgentWorkflowParams
): Promise<void> {
  const { executionId, agentSeatId, skillName, input, config } = params;

  try {
    const claimed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: { in: [...AGENT_EXECUTION_CLAIMABLE_STATUSES] } },
      data: { status: "running", pausedReason: null, completedAt: null },
    });
    if (claimed.count === 0) return;

    await addLog(executionId, "info", "Execution starting", {
      agentSeatId,
      skillName,
      inputKeys: Object.keys(input),
    });

    const agentSeat = await prisma.agentSeat.findUnique({
      where: { id: agentSeatId },
      select: { userId: true, orgId: true },
    });
    if (!agentSeat) throw new AgentExecutionError(safeExecutionErrorMessage("AGENT_SEAT_NOT_FOUND"), "AGENT_SEAT_NOT_FOUND");

    let killSwitchStatus;
    try {
      killSwitchStatus = await getDurableKillSwitchStatus({
        capability: [skillName, "agent.execute"],
        agentId: agentSeatId,
        tenantId: agentSeat.orgId ?? agentSeat.userId,
      });
    } catch {
      await addLog(executionId, "error", "Emergency control state could not be verified; provider execution was denied.", {
        errorCode: "KILL_SWITCH_CHECK_FAILED",
        check: "durable-kill-switch-state",
      });
      throw new AgentExecutionError(safeExecutionErrorMessage("KILL_SWITCH_CHECK_FAILED"), "KILL_SWITCH_CHECK_FAILED");
    }
    if (killSwitchStatus.blocked) {
      await addLog(executionId, "warn", "Execution blocked by an active emergency order.", {
        errorCode: "KILL_SWITCH_ACTIVE",
        orderId: killSwitchStatus.matchingOrder?.orderId,
        scope: killSwitchStatus.matchingOrder?.scope,
      });
      throw new AgentExecutionError(safeExecutionErrorMessage("KILL_SWITCH_ACTIVE"), "KILL_SWITCH_ACTIVE");
    }

    // ── Step 1: Load skill from registry ────────────────────────────────────
    await addLog(executionId, "info", `Loading skill: ${skillName}`);

    const allSkills = await getAllSkills();
    const skill = allSkills.find((s) => s.skillName === skillName);

    if (!skill) {
      throw new AgentExecutionError(
        `Skill "${skillName}" not found in registry.`,
        "SKILL_NOT_FOUND"
      );
    }

    const skillArtifact = await loadVerifiedSkillArtifact(skill.skillName);
    if (!skillArtifact || !skillArtifact.skill?.content) {
      throw new AgentExecutionError(
        `Skill "${skillName}" could not be loaded.`,
        "SKILL_INVALID"
      );
    }

    await addLog(executionId, "info", "Skill loaded successfully", {
      skillName: skill.skillName,
      tier: skill.tier,
      domain: skill.domain,
    });

    // ── Step 2: Initialize model adapter ────────────────────────────────────
    let executionConfig;
    try {
      executionConfig = validateAgentExecutionConfiguration(config);
    } catch (error) {
      if (error instanceof AgentExecutionPolicyError) throw new AgentExecutionError(error.message, error.code);
      throw error;
    }

    const modelName = executionConfig.model ?? process.env.ANTHROPIC_DEFAULT_MODEL ?? "claude-sonnet-5";
    await addLog(executionId, "info", `Initializing model: ${modelName}`);

    let adapter: AnthropicAdapter;
    try {
      adapter = new AnthropicAdapter(modelName);

      if (!adapter.isConfigured()) {
        throw new ModelProviderNotConfiguredError("Anthropic API is not configured. Set ANTHROPIC_API_KEY environment variable.");
      }
    } catch (error) {
      if (error instanceof ModelProviderNotConfiguredError) {
        throw new AgentExecutionError(
          "Anthropic API is not configured. Set ANTHROPIC_API_KEY environment variable.",
          "MODEL_PROVIDER_NOT_CONFIGURED"
        );
      }
      throw error;
    }

    // ── Step 3: Construct system prompt and user message ───────────────────
    const systemPrompt = skillArtifact.skill.content;
    const userMessage = JSON.stringify(input, null, 2);

    await addLog(executionId, "info", "Invoking model", {
      systemPromptLength: systemPrompt.length,
      userMessageLength: userMessage.length,
    });

    const statusBeforeProviderCall = await checkExecutionStatus(executionId);
    if (await finalizeExecutionControlRequest(executionId, statusBeforeProviderCall)) {
      await addLog(executionId, "info", `Execution control request acknowledged before provider call (${statusBeforeProviderCall}).`);
      return;
    }

    // ── Step 4: Execute model invocation with pause checks ─────────────────
    let fullResponse = "";
    const startTime = Date.now();

    try {
      // This is one non-streaming provider request. Inngest cancellation does not
      // interrupt an active step, so pause/terminate are finalized at its boundary.
      const response = await adapter.execute({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        temperature: executionConfig.temperature ?? 0.7,
        maxTokens: executionConfig.maxTokens ?? 4096,
        metadata: { classification: AGENT_EXECUTION_DATA_CLASSIFICATION },
      });

      fullResponse = response.content;

      // Check if execution was paused or terminated during model call
      const currentStatus = await checkExecutionStatus(executionId);
      if (await finalizeExecutionControlRequest(executionId, currentStatus)) {
        await addLog(executionId, "info", `Execution control request acknowledged after provider call (${currentStatus}).`);
        return; // Exit without marking as failed
      }

      const duration = Date.now() - startTime;
      await addLog(executionId, "info", "Model invocation completed", {
        durationMs: duration,
        responseLength: fullResponse.length,
      });

      // ── Step 5: Parse and store output ────────────────────────────────────
      let structuredOutput: Record<string, unknown>;
      try {
        // Try to parse as JSON first
        structuredOutput = JSON.parse(fullResponse);
      } catch {
        // If not JSON, wrap in object
        structuredOutput = {
          raw: fullResponse,
          type: "text",
        };
      }

      const completed = await prisma.agentExecution.updateMany({
        where: { id: executionId, status: "running" },
        data: {
          output: structuredOutput as any,
          status: "success",
          completedAt: new Date(),
          metadata: {
            skillName,
            modelName,
            durationMs: duration,
          } as any,
        },
      });
      if (completed.count === 0) {
        // Pause or termination won the race with completion. Keep that state.
        return;
      }

      await addLog(executionId, "info", "Execution completed successfully");
    } catch (error) {
      const currentStatus = await checkExecutionStatus(executionId);
      if (await finalizeExecutionControlRequest(executionId, currentStatus)) {
        await addLog(executionId, "info", `Execution control request acknowledged after provider call ended (${currentStatus}).`);
        return;
      }

      await addLog(executionId, "error", "Model invocation failed.", {
        errorCode: "MODEL_INVOCATION_FAILED",
        errorType: error instanceof Error ? error.constructor.name : "Unknown",
      });

      throw new AgentExecutionError(
        safeExecutionErrorMessage("MODEL_INVOCATION_FAILED"),
        "MODEL_INVOCATION_FAILED"
      );
    }
  } catch (error) {
    const errorCode =
      error instanceof AgentExecutionError ? error.code : "EXECUTION_FAILED";
    const safeErrorMessage = safeExecutionErrorMessage(errorCode);

    await addLog(executionId, "error", "Execution failed.", {
      errorCode,
      errorType: error instanceof Error ? error.constructor.name : "Unknown",
    });

    const failed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: "running" },
      data: {
        status: "failed",
        completedAt: new Date(),
        metadata: {
          error: safeErrorMessage,
          errorCode,
        },
      },
    });

    if (failed.count === 0) {
      const latestStatus = await checkExecutionStatus(executionId);
      if (await finalizeExecutionControlRequest(executionId, latestStatus)) return;
    }

    // Re-throw for Inngest retry logic
    throw error;
  }
}
