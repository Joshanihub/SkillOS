/**
 * SkillOS Agent Executor
 *
 * Runtime engine for executing AI agents with skills from the registry.
 * Handles skill loading, one model invocation, pause/termination checks, and
 * error recovery. Provider output is stored before success or pause is acknowledged.
 *
 * This module is called by Inngest background jobs for long-running executions.
 */

import { prisma } from "@/lib/prisma";
import { resolvePlatformSkillActivation } from "@/lib/platform-skill-activation";
import { AnthropicAdapter } from "@/lib/adapters/anthropic";
import { ModelProviderNotConfiguredError } from "@/lib/adapters";
import { AGENT_EXECUTION_CLAIMABLE_STATUSES } from "@/lib/agent-execution-lifecycle";
import {
  AgentExecutionControlAbortError,
  executeProviderRequestWithAgentControl,
} from "@/lib/agent-execution-provider-control";
import {
  commitAgentExecutionResponse,
  readAgentResponseCheckpoint,
} from "@/lib/agent-execution-checkpoint";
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
    case "SKILL_PUBLICATION_UNVERIFIED":
      return "Skill publication status could not be verified, so the provider call was stopped.";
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
    case "EXECUTION_CHECKPOINT_INVALID":
      return "The saved provider response could not be verified. The run was not repeated to avoid an unexpected duplicate provider call.";
    case "EXECUTION_CONTROL_CHECK_FAILED":
      return "Execution control could not be verified, so the provider request was aborted. Check the run status before retrying.";
    case "EXECUTION_STATE_CHANGED":
      return "The execution state changed while the provider was running. Refresh the run before taking another action.";
    case "RESPONSE_CHECKPOINT_FAILED":
      return "The provider response could not be saved. Check the execution state before retrying.";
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
 * Pause and termination requests are finalized only after the provider request
 * has ended or the worker has aborted it, preserving truthful execution status.
 */
async function finalizeExecutionControlRequest(
  executionId: string,
  status: string,
  providerAbort?: AgentExecutionControlAbortError,
): Promise<boolean> {
  if (status === "pausing") {
    const changed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: "pausing" },
      data: {
        status: "paused",
        completedAt: null,
        ...(providerAbort ? {
          pausedReason: providerAbort.reason === "pause_requested"
            ? "Paused after aborting the active provider request. No response was saved; resume starts a new provider call and may incur charges for partial provider work."
            : "Paused after execution control could not be verified. No response was saved; review the execution before resuming.",
        } : {}),
      },
    });
    if (changed.count > 0) return true;
    const latestStatus = await checkExecutionStatus(executionId);
    return latestStatus === status ? false : finalizeExecutionControlRequest(executionId, latestStatus, providerAbort);
  }

  if (status === "terminating") {
    const changed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: "terminating" },
      data: { status: "terminated", completedAt: new Date() },
    });
    if (changed.count > 0) return true;
    const latestStatus = await checkExecutionStatus(executionId);
    return latestStatus === status ? false : finalizeExecutionControlRequest(executionId, latestStatus, providerAbort);
  }

  return status === "paused" || status === "terminated";
}

async function commitProviderResponse(params: {
  executionId: string;
  output: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  reusedCheckpoint?: boolean;
}): Promise<"completed" | "paused_checkpointed" | "terminated" | "already_finalized"> {
  return commitAgentExecutionResponse({
    ...params,
    store: {
      read: async (executionId) => prisma.agentExecution.findUnique({
        where: { id: executionId },
        select: { status: true, metadata: true, output: true },
      }),
      transition: async (executionId, expectedStatus, update) => {
        const { status, completedAt, pausedReason, output, metadata } = update;
        const changed = await prisma.agentExecution.updateMany({
          where: { id: executionId, status: expectedStatus },
          data: {
            status,
            completedAt,
            ...(pausedReason !== undefined ? { pausedReason } : {}),
            ...(output !== undefined ? { output: output as any } : {}),
            metadata: metadata as any,
          },
        });
        return changed.count > 0;
      },
    },
  });
}

/**
 * Main agent executor.
 * Loads a verified skill, invokes one hosted model call, and records its output.
 */
export async function executeAgentWorkflow(
  params: ExecuteAgentWorkflowParams
): Promise<void> {
  const { executionId, agentSeatId, skillName, input, config } = params;
  let providerResponseReceived = false;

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

    const savedExecution = await prisma.agentExecution.findUnique({
      where: { id: executionId },
      select: { metadata: true, output: true },
    });
    const savedResponse = readAgentResponseCheckpoint(savedExecution?.metadata, savedExecution?.output);
    if (savedResponse.kind === "invalid") {
      throw new AgentExecutionError(
        safeExecutionErrorMessage("EXECUTION_CHECKPOINT_INVALID"),
        "EXECUTION_CHECKPOINT_INVALID",
      );
    }
    if (savedResponse.kind === "valid") {
      const currentStatus = await checkExecutionStatus(executionId);
      if (await finalizeExecutionControlRequest(executionId, currentStatus)) {
        await addLog(executionId, "info", `Execution control request acknowledged before reusing its saved provider response (${currentStatus}).`);
        return;
      }

      let result: "completed" | "paused_checkpointed" | "terminated" | "already_finalized";
      try {
        result = await commitProviderResponse({
          executionId,
          output: savedResponse.output,
          reusedCheckpoint: true,
        });
      } catch {
        throw new AgentExecutionError(
          safeExecutionErrorMessage("RESPONSE_CHECKPOINT_FAILED"),
          "RESPONSE_CHECKPOINT_FAILED",
        );
      }
      if (result === "completed" || result === "already_finalized") {
        await addLog(executionId, "info", "Saved provider response finalized without another model invocation.");
      } else {
        await addLog(executionId, "info", `Saved provider response retained while execution entered ${result}.`);
      }
      return;
    }

    // ── Step 1: Load skill from registry ────────────────────────────────────
    await addLog(executionId, "info", `Loading skill: ${skillName}`);

    const skillActivation = await resolvePlatformSkillActivation(skillName);
    if (!skillActivation.allowed) {
      const errorCode = skillActivation.reason === "invalid_skill_name"
        || skillActivation.reason === "not_publishable"
        || skillActivation.reason === "skill_not_found"
        ? "SKILL_NOT_FOUND"
        : skillActivation.reason === "database_unavailable"
          || skillActivation.reason === "database_metadata_invalid"
          || skillActivation.reason === "database_metadata_ambiguous"
            ? "SKILL_PUBLICATION_UNVERIFIED"
            : "SKILL_INVALID";
      await addLog(executionId, "error", "Skill activation eligibility check failed before the provider call.", {
        errorCode,
        check: skillActivation.reason,
      });
      throw new AgentExecutionError(safeExecutionErrorMessage(errorCode), errorCode);
    }
    const skillArtifact = skillActivation.artifact;
    const skill = skillArtifact.skill;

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
    const startTime = Date.now();
    let fullResponse: string;
    try {
      // The provider is called once without token streaming. Durable execution
      // status polling forwards pause/terminate to the provider's timed signal.
      const response = await executeProviderRequestWithAgentControl({
        readExecutionStatus: () => checkExecutionStatus(executionId),
        executeProviderRequest: (signal) => adapter.execute({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          temperature: executionConfig.temperature ?? 0.7,
          maxTokens: executionConfig.maxTokens ?? 4096,
          metadata: { classification: AGENT_EXECUTION_DATA_CLASSIFICATION },
          signal,
        }),
      });

      providerResponseReceived = true;
      fullResponse = response.content;
    } catch (error) {
      const currentStatus = await checkExecutionStatus(executionId);
      const providerAbort = error instanceof AgentExecutionControlAbortError ? error : undefined;
      if (await finalizeExecutionControlRequest(executionId, currentStatus, providerAbort)) {
        const controlLog = providerAbort && currentStatus === "pausing"
          ? "Pause aborted the active provider request before a response checkpoint was saved. Resume may require a new provider call."
          : providerAbort
            ? "Termination aborted the active provider request before a response checkpoint was saved."
            : `Execution control request acknowledged after provider call failed (${currentStatus}).`;
        await addLog(executionId, "info", controlLog);
        return;
      }

      if (providerAbort) {
        const errorCode = providerAbort.reason === "control_state_unavailable"
          ? "EXECUTION_CONTROL_CHECK_FAILED"
          : "EXECUTION_STATE_CHANGED";
        await addLog(executionId, "error", "Provider request stopped after execution control changed or became unavailable.", {
          errorCode,
          controlReason: providerAbort.reason,
        });
        throw new AgentExecutionError(safeExecutionErrorMessage(errorCode), errorCode);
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

    const duration = Date.now() - startTime;
    let structuredOutput: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(fullResponse);
      structuredOutput = parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : { value: parsed, type: "json" };
    } catch {
      structuredOutput = { raw: fullResponse, type: "text" };
    }

    let responseOutcome: "completed" | "paused_checkpointed" | "terminated" | "already_finalized";
    try {
      responseOutcome = await commitProviderResponse({
        executionId,
        output: structuredOutput,
        metadata: { skillName, modelName, durationMs: duration },
      });
    } catch (error) {
      try {
        await addLog(executionId, "error", "Provider response could not be durably saved.", {
          errorCode: "RESPONSE_CHECKPOINT_FAILED",
          errorType: error instanceof Error ? error.constructor.name : "Unknown",
        });
      } catch {
        // Preserve the checkpoint failure; logs must not hide the primary error.
      }
      throw new AgentExecutionError(
        safeExecutionErrorMessage("RESPONSE_CHECKPOINT_FAILED"),
        "RESPONSE_CHECKPOINT_FAILED",
      );
    }

    if (responseOutcome === "paused_checkpointed") {
      await addLog(executionId, "info", "Pause acknowledged; provider response checkpointed for resume.");
    } else if (responseOutcome === "completed" || responseOutcome === "already_finalized") {
      await addLog(executionId, "info", "Execution completed successfully");
    } else {
      await addLog(executionId, "info", "Termination acknowledged after the provider response was received.");
    }
  } catch (error) {
    const errorCode =
      error instanceof AgentExecutionError ? error.code : "EXECUTION_FAILED";
    const safeErrorMessage = safeExecutionErrorMessage(errorCode);

    if (errorCode === "RESPONSE_CHECKPOINT_FAILED" || errorCode === "EXECUTION_CHECKPOINT_INVALID") {
      try {
        const current = await prisma.agentExecution.findUnique({
          where: { id: executionId },
          select: { status: true, metadata: true },
        });
        if (current && ["running", "pausing", "failed", "paused"].includes(current.status)) {
          const previousMetadata = current.metadata && typeof current.metadata === "object" && !Array.isArray(current.metadata)
            ? current.metadata as Record<string, unknown>
            : {};
          const timestamp = new Date().toISOString();
          const metadata = {
            ...previousMetadata,
            error: safeErrorMessage,
            errorCode,
            automaticRetryDisabled: true,
          };
          if (current.status === "pausing") {
            await prisma.agentExecution.updateMany({
              where: { id: executionId, status: "pausing" },
              data: {
                status: "paused",
                completedAt: null,
                pausedReason: "The provider response could not be verified or saved. Resume is blocked to avoid an unexpected duplicate provider call; start a new run after reviewing this execution.",
                metadata: { ...metadata, pauseAcknowledgedAt: timestamp } as any,
              },
            });
          } else if (current.status === "running") {
            await prisma.agentExecution.updateMany({
              where: { id: executionId, status: "running" },
              data: { status: "failed", completedAt: new Date(), metadata: metadata as any },
            });
          } else {
            await prisma.agentExecution.updateMany({
              where: { id: executionId, status: current.status },
              data: { metadata: metadata as any },
            });
          }
        }
      } catch {
        // Leave the worker state recoverable if the database cannot record the safety marker.
      }
      throw error;
    }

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
      if (!providerResponseReceived && await finalizeExecutionControlRequest(executionId, latestStatus)) return;
    }

    // Re-throw for Inngest retry logic
    throw error;
  }
}
