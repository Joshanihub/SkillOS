/**
 * SkillOS Agent Executor
 *
 * Runtime engine for executing AI agents with skills from the registry.
 * Handles skill loading, model invocation, streaming output, pause/resume signals,
 * and error recovery.
 *
 * This module is called by Inngest background jobs for long-running executions.
 */

import { prisma } from "@/lib/prisma";
import { getAllSkills, loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { AnthropicAdapter } from "@/lib/adapters/anthropic";
import { ModelProviderNotConfiguredError } from "@/lib/adapters";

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

  const logs = (execution.logs as ExecutionLog[]) || [];
  logs.push({
    timestamp: new Date().toISOString(),
    level,
    message,
    metadata,
  });

  await prisma.agentExecution.update({
    where: { id: executionId },
    data: { logs },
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
 * Update execution status and optionally set completion time.
 */
async function updateExecutionStatus(
  executionId: string,
  status: string,
  metadata?: Record<string, unknown>
): Promise<void> {
  const updates: any = { status };

  if (metadata) {
    updates.metadata = metadata;
  }

  if (["success", "failed", "terminated"].includes(status)) {
    updates.completedAt = new Date();
  }

  await prisma.agentExecution.update({
    where: { id: executionId },
    data: updates,
  });
}

/**
 * Main agent workflow executor.
 * Loads skill, invokes model, streams output, handles pause/resume.
 */
export async function executeAgentWorkflow(
  params: ExecuteAgentWorkflowParams
): Promise<void> {
  const { executionId, agentSeatId, skillName, input, config } = params;

  try {
    await addLog(executionId, "info", "Execution starting", {
      agentSeatId,
      skillName,
      inputKeys: Object.keys(input),
    });

    // Update status to running
    await updateExecutionStatus(executionId, "running");

    // ── Step 1: Load skill from registry ────────────────────────────────────
    await addLog(executionId, "info", `Loading skill: ${skillName}`);

    const allSkills = await getAllSkills();
    const skill = allSkills.find((s) => s.name === skillName);

    if (!skill) {
      throw new AgentExecutionError(
        `Skill "${skillName}" not found in registry.`,
        "SKILL_NOT_FOUND"
      );
    }

    const skillArtifact = await loadVerifiedSkillArtifact(skill.name);
    if (!skillArtifact || !skillArtifact.prompt?.systemPrompt) {
      throw new AgentExecutionError(
        `Skill "${skillName}" has no system prompt.`,
        "SKILL_INVALID"
      );
    }

    await addLog(executionId, "info", "Skill loaded successfully", {
      skillName: skill.name,
      tier: skill.tier,
      domain: skill.metadata?.domain,
    });

    // ── Step 2: Initialize model adapter ────────────────────────────────────
    const modelName = (config?.model as string) || "claude-sonnet-5";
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
    const systemPrompt = skillArtifact.prompt.systemPrompt;
    const userMessage = JSON.stringify(input, null, 2);

    await addLog(executionId, "info", "Invoking model", {
      systemPromptLength: systemPrompt.length,
      userMessageLength: userMessage.length,
    });

    // ── Step 4: Execute model invocation with pause checks ─────────────────
    let fullResponse = "";
    const startTime = Date.now();

    try {
      // Simple non-streaming invocation for MVP
      // TODO: Add streaming support with pause/resume checks in Phase 3.2
      const response = await adapter.execute({
        model: modelName,
        messages: [{ role: "user", content: userMessage }],
        system: systemPrompt,
        temperature: (config?.temperature as number) || 0.7,
        maxTokens: (config?.maxTokens as number) || 4096,
      });

      fullResponse = response.content;

      // Check if execution was paused or terminated during model call
      const currentStatus = await checkExecutionStatus(executionId);
      if (currentStatus === "paused") {
        await addLog(executionId, "info", "Execution paused during model invocation");
        return; // Exit without marking as failed
      }
      if (currentStatus === "terminated") {
        await addLog(executionId, "info", "Execution terminated during model invocation");
        return; // Exit without marking as failed
      }

      const duration = Date.now() - startTime;
      await addLog(executionId, "info", "Model invocation completed", {
        durationMs: duration,
        responseLength: fullResponse.length,
        inputTokens: response.usage?.inputTokens,
        outputTokens: response.usage?.outputTokens,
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

      await prisma.agentExecution.update({
        where: { id: executionId },
        data: {
          output: structuredOutput,
          status: "success",
          completedAt: new Date(),
          metadata: {
            skillName,
            modelName,
            durationMs: duration,
            inputTokens: response.usage?.inputTokens,
            outputTokens: response.usage?.outputTokens,
          },
        },
      });

      await addLog(executionId, "info", "Execution completed successfully");
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown model error";
      await addLog(executionId, "error", `Model invocation failed: ${errorMessage}`, {
        errorType: error instanceof Error ? error.constructor.name : "Unknown",
      });

      throw new AgentExecutionError(
        `Model invocation failed: ${errorMessage}`,
        "MODEL_INVOCATION_FAILED"
      );
    }
  } catch (error) {
    // Handle execution errors
    const errorMessage =
      error instanceof Error ? error.message : "Unknown execution error";
    const errorCode =
      error instanceof AgentExecutionError ? error.code : "EXECUTION_FAILED";

    await addLog(executionId, "error", `Execution failed: ${errorMessage}`, {
      errorCode,
      errorType: error instanceof Error ? error.constructor.name : "Unknown",
    });

    await prisma.agentExecution.update({
      where: { id: executionId },
      data: {
        status: "failed",
        completedAt: new Date(),
        metadata: {
          error: errorMessage,
          errorCode,
          stackTrace:
            error instanceof Error ? error.stack?.split("\n").slice(0, 5) : undefined,
        },
      },
    });

    // Re-throw for Inngest retry logic
    throw error;
  }
}

/**
 * Resume a paused execution.
 * Currently re-invokes from scratch; TODO: add checkpoint/resume support.
 */
export async function resumeAgentExecution(executionId: string): Promise<void> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    include: {
      agent: {
        select: {
          id: true,
          skillName: true,
          config: true,
        },
      },
    },
  });

  if (!execution) {
    throw new AgentExecutionError("Execution not found", "EXECUTION_NOT_FOUND");
  }

  if (execution.status !== "paused") {
    throw new AgentExecutionError(
      `Cannot resume execution with status: ${execution.status}`,
      "INVALID_STATUS"
    );
  }

  // Re-invoke the workflow
  await executeAgentWorkflow({
    executionId: execution.id,
    agentSeatId: execution.agent.id,
    skillName: execution.agent.skillName,
    input: (execution.input as Record<string, unknown>) || {},
    config: (execution.agent.config as Record<string, unknown>) || {},
  });
}
