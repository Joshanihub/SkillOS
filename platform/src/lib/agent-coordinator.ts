/**
 * SkillOS Agent Coordinator
 *
 * Core orchestration layer for autonomous AI agent lifecycle management.
 * Handles agent seat creation, execution triggering, status monitoring,
 * and lifecycle control (pause/resume/terminate).
 *
 * Authorization: All functions verify userId ownership before operations.
 * Execution: Long-running executions are delegated to Inngest background jobs.
 */

import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { isAgentPauseAcknowledged } from "@/lib/agent-execution-lifecycle";
import { Prisma } from "@prisma/client";
import type { AgentSeat, AgentExecution } from "@prisma/client";

export class AgentCoordinatorError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = "AgentCoordinatorError";
  }
}

// ── Agent Seat Management ────────────────────────────────────────────────────

export interface CreateAgentSeatParams {
  userId: string;
  seatCode: string;
  skillName: string;
  config?: Record<string, unknown>;
}

/**
 * Create a new agent seat with a specific skill assignment.
 * Seat codes must be unique per user.
 */
export async function createAgentSeat(params: CreateAgentSeatParams): Promise<AgentSeat> {
  // Check if seat code already exists for this user
  const existing = await prisma.agentSeat.findUnique({
    where: {
      userId_seatCode: {
        userId: params.userId,
        seatCode: params.seatCode,
      },
    },
  });

  if (existing) {
    throw new AgentCoordinatorError(
      `Agent seat with code "${params.seatCode}" already exists for this user.`,
      "SEAT_CODE_EXISTS"
    );
  }

  const agentSeat = await prisma.agentSeat.create({
    data: {
      userId: params.userId,
      seatCode: params.seatCode,
      skillName: params.skillName,
      config: params.config as any || {},
    },
  });

  return agentSeat;
}

/**
 * List all agent seats owned by a user.
 * Includes execution count and most recent execution status.
 */
export async function listAgentSeats(userId: string): Promise<
  Array<
    AgentSeat & {
      executionCount: number;
      lastExecutionStatus: string | null;
      lastExecutionAt: Date | null;
    }
  >
> {
  const seats = await prisma.agentSeat.findMany({
    where: { userId },
    include: {
      executions: {
        orderBy: { startedAt: "desc" },
        take: 1,
        select: {
          status: true,
          startedAt: true,
        },
      },
      _count: {
        select: { executions: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return seats.map((seat) => ({
    id: seat.id,
    userId: seat.userId,
    seatCode: seat.seatCode,
    skillName: seat.skillName,
    config: seat.config,
    createdAt: seat.createdAt,
    executionCount: seat._count.executions,
    lastExecutionStatus: seat.executions[0]?.status || null,
    lastExecutionAt: seat.executions[0]?.startedAt || null,
  }));
}

/**
 * Get a single agent seat by ID with ownership verification.
 */
export async function getAgentSeat(
  agentId: string,
  userId: string
): Promise<AgentSeat | null> {
  return await prisma.agentSeat.findFirst({
    where: {
      id: agentId,
      userId,
    },
  });
}

/**
 * Delete an agent seat and all its executions.
 * Cascading delete handled by Prisma schema.
 */
export async function deleteAgentSeat(
  agentId: string,
  userId: string
): Promise<void> {
  const seat = await getAgentSeat(agentId, userId);
  if (!seat) {
    throw new AgentCoordinatorError(
      "Agent seat not found or access denied.",
      "SEAT_NOT_FOUND"
    );
  }

  // Check for running executions
  const runningExecution = await prisma.agentExecution.findFirst({
    where: {
      agentId,
      status: { in: ["pending", "running", "paused"] },
    },
  });

  if (runningExecution) {
    throw new AgentCoordinatorError(
      "Cannot delete agent seat with running executions. Terminate them first.",
      "SEAT_HAS_RUNNING_EXECUTIONS"
    );
  }

  await prisma.agentSeat.delete({
    where: { id: agentId },
  });
}

// ── Agent Execution Management ───────────────────────────────────────────────

export interface StartExecutionParams {
  agentId: string;
  userId: string;
  input: Record<string, unknown>;
}

/**
 * Start a new execution on an agent seat.
 * Creates execution record and triggers background job via Inngest.
 */
export async function startExecution(
  params: StartExecutionParams
): Promise<AgentExecution> {
  // Verify ownership
  const seat = await getAgentSeat(params.agentId, params.userId);
  if (!seat) {
    throw new AgentCoordinatorError(
      "Agent seat not found or access denied.",
      "SEAT_NOT_FOUND"
    );
  }

  // Check for existing pending/running executions (one at a time)
  const existingExecution = await prisma.agentExecution.findFirst({
    where: {
      agentId: params.agentId,
      status: { in: ["pending", "running", "paused"] },
    },
  });

  if (existingExecution) {
    throw new AgentCoordinatorError(
      "Agent already has a running execution. Wait for it to complete or terminate it first.",
      "EXECUTION_ALREADY_RUNNING"
    );
  }

  // Create execution record
  const execution = await prisma.agentExecution.create({
    data: {
      agentId: params.agentId,
      status: "pending",
      input: params.input as any,
      logs: [] as any,
      metadata: {} as any,
      workflowId: null,
      runId: null,
    },
  });

  // Trigger background job
  try {
    await inngest.send({
      name: "agent/execution.start",
      data: {
        executionId: execution.id,
        agentSeatId: seat.id,
        skillName: seat.skillName,
        input: params.input,
        config: seat.config,
      },
    });
  } catch (error) {
    // Mark execution as failed if job dispatch fails
    await prisma.agentExecution.update({
      where: { id: execution.id },
      data: {
        status: "failed",
        metadata: {
          error: "Failed to dispatch execution job",
          details: error instanceof Error ? error.message : "Unknown error",
        } as any,
        completedAt: new Date(),
      },
    });
    throw new AgentCoordinatorError(
      "Failed to start execution job. The execution has been marked as failed.",
      "JOB_DISPATCH_FAILED"
    );
  }

  return execution;
}

/**
 * Get execution status with logs and metadata.
 * Verifies user owns the agent seat.
 */
export async function getExecutionStatus(
  executionId: string,
  userId: string
): Promise<
  AgentExecution & {
    agentSeatCode: string;
    skillName: string;
  }
> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    include: {
      agent: {
        select: {
          userId: true,
          seatCode: true,
          skillName: true,
        },
      },
    },
  });

  if (!execution) {
    throw new AgentCoordinatorError("Execution not found.", "EXECUTION_NOT_FOUND");
  }

  // Verify ownership
  if (execution.agent.userId !== userId) {
    throw new AgentCoordinatorError(
      "Execution not found or access denied.",
      "EXECUTION_NOT_FOUND"
    );
  }

  return {
    id: execution.id,
    agentId: execution.agentId,
    status: execution.status,
    input: execution.input,
    output: execution.output,
    logs: execution.logs,
    metadata: execution.metadata,
    pausedReason: execution.pausedReason,
    startedAt: execution.startedAt,
    completedAt: execution.completedAt,
    agentSeatCode: execution.agent.seatCode,
    skillName: execution.agent.skillName,
    workflowId: null,
    runId: null,
  };
}

/**
 * List executions for an agent seat.
 */
export async function listExecutions(
  agentId: string,
  userId: string,
  options?: { limit?: number; status?: string }
): Promise<AgentExecution[]> {
  // Verify ownership
  const seat = await getAgentSeat(agentId, userId);
  if (!seat) {
    throw new AgentCoordinatorError(
      "Agent seat not found or access denied.",
      "SEAT_NOT_FOUND"
    );
  }

  return await prisma.agentExecution.findMany({
    where: {
      agentId,
      ...(options?.status ? { status: options.status } : {}),
    },
    orderBy: { startedAt: "desc" },
    take: options?.limit || 50,
  });
}

// ── Execution Lifecycle Control ──────────────────────────────────────────────

/**
 * Pause a running execution.
 * Sets status to "paused" - the executor checks this status and stops processing.
 */
export async function pauseExecution(
  executionId: string,
  userId: string,
  reason?: string
): Promise<AgentExecution> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    include: {
      agent: {
        select: { userId: true },
      },
    },
  });

  if (!execution || execution.agent.userId !== userId) {
    throw new AgentCoordinatorError(
      "Execution not found or access denied.",
      "EXECUTION_NOT_FOUND"
    );
  }

  if (execution.status !== "running") {
    throw new AgentCoordinatorError(
      `Cannot pause execution with status "${execution.status}". Only running executions can be paused.`,
      "INVALID_EXECUTION_STATUS"
    );
  }

  const changed = await prisma.agentExecution.updateMany({
    where: { id: executionId, status: "running" },
    data: {
      status: "paused",
      pausedReason: reason || "User-initiated pause",
      metadata: {
        ...(execution.metadata as Record<string, unknown> | null || {}),
        pauseRequestedAt: new Date().toISOString(),
      } as any,
    },
  });
  if (!changed.count) {
    throw new AgentCoordinatorError("Execution changed state before the pause request was applied.", "INVALID_EXECUTION_STATUS");
  }
  return await prisma.agentExecution.findUniqueOrThrow({ where: { id: executionId } });
}

/**
 * Restart a paused execution from its original input.
 * No per-provider checkpoint exists, so completed model work may be repeated.
 */
export async function resumeExecution(
  executionId: string,
  userId: string
): Promise<AgentExecution> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    include: {
      agent: {
        select: { id: true, userId: true, skillName: true, config: true },
      },
    },
  });

  if (!execution || execution.agent.userId !== userId) {
    throw new AgentCoordinatorError(
      "Execution not found or access denied.",
      "EXECUTION_NOT_FOUND"
    );
  }

  if (execution.status !== "paused") {
    throw new AgentCoordinatorError(
      `Cannot resume execution with status "${execution.status}". Only paused executions can be resumed.`,
      "INVALID_EXECUTION_STATUS"
    );
  }

  const metadata = execution.metadata && typeof execution.metadata === "object" && !Array.isArray(execution.metadata)
    ? execution.metadata as Record<string, unknown>
    : {};
  if (!isAgentPauseAcknowledged(execution.status, metadata)) {
    throw new AgentCoordinatorError(
      "The worker has not confirmed that this execution is paused yet. Check status again before restarting it.",
      "PAUSE_NOT_ACKNOWLEDGED"
    );
  }
  const resumeMetadata = { ...metadata };
  delete resumeMetadata.pauseAcknowledgedAt;

  const changed = await prisma.agentExecution.updateMany({
    where: { id: executionId, status: "paused" },
    data: {
      status: "pending",
      pausedReason: null,
      completedAt: null,
      output: Prisma.DbNull,
      metadata: {
        ...resumeMetadata,
        resumeRequestedAt: new Date().toISOString(),
      } as any,
    },
  });
  if (!changed.count) {
    throw new AgentCoordinatorError("Execution changed state before the restart was queued.", "INVALID_EXECUTION_STATUS");
  }

  try {
    await inngest.send({
      name: "agent/execution.start",
      data: {
        executionId: execution.id,
        agentSeatId: execution.agent.id,
        skillName: execution.agent.skillName,
        input: (execution.input as Record<string, unknown> | null) ?? {},
        config: (execution.agent.config as Record<string, unknown> | null) ?? {},
      },
    });
  } catch {
    await prisma.agentExecution.updateMany({
      where: { id: executionId, status: "pending" },
      data: {
        status: "paused",
        pausedReason: "Restart could not be queued. Retry after the worker connection recovers.",
        metadata: metadata as any,
      },
    });
    throw new AgentCoordinatorError("The paused execution could not be queued for restart.", "JOB_DISPATCH_FAILED");
  }

  return await prisma.agentExecution.findUniqueOrThrow({ where: { id: executionId } });
}

/**
 * Terminate a running or paused execution.
 * Sets status to "terminated" and marks completion time.
 * Cannot be resumed after termination.
 */
export async function terminateExecution(
  executionId: string,
  userId: string,
  reason?: string
): Promise<AgentExecution> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    include: {
      agent: {
        select: { userId: true },
      },
    },
  });

  if (!execution || execution.agent.userId !== userId) {
    throw new AgentCoordinatorError(
      "Execution not found or access denied.",
      "EXECUTION_NOT_FOUND"
    );
  }

  if (!["pending", "running", "paused"].includes(execution.status)) {
    throw new AgentCoordinatorError(
      `Cannot terminate execution with status "${execution.status}". Only pending/running/paused executions can be terminated.`,
      "INVALID_EXECUTION_STATUS"
    );
  }

  const changed = await prisma.agentExecution.updateMany({
    where: { id: executionId, status: { in: ["pending", "running", "paused"] } },
    data: {
      status: "terminated",
      completedAt: new Date(),
      metadata: {
        ...(execution.metadata as any || {}),
        terminationReason: reason || "User-initiated termination",
      } as any,
    },
  });
  if (!changed.count) {
    throw new AgentCoordinatorError("Execution changed state before termination was applied.", "INVALID_EXECUTION_STATUS");
  }

  try {
    await inngest.send({ name: "agent/execution.cancel", data: { executionId } });
  } catch {
    // The persisted terminal state remains authoritative. The worker also checks
    // it after the provider call, so a missed event cannot overwrite termination.
    console.error(`[Agent Coordinator] Cancellation event could not be sent for execution ${executionId}.`);
  }

  return await prisma.agentExecution.findUniqueOrThrow({ where: { id: executionId } });
}
