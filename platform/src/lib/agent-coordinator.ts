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
import { AGENT_EXECUTION_ACTIVE_STATUSES, AGENT_EXECUTION_TERMINATABLE_STATUSES, isAgentExecutionManualRetryBlocked, isAgentPauseAcknowledged } from "@/lib/agent-execution-lifecycle";
import { Prisma } from "@prisma/client";
import type { AgentSeat, AgentExecution } from "@prisma/client";
import { consumeEntitlement, EntitlementQuotaUnavailableError, recordConsumedEntitlementSideEffects, type EntitlementResult, type Plan, type QuotaCheckContext } from "@/lib/entitlements";
import { isAccountActive } from "@/lib/account-status";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";
import { resolveEffectivePlan, resolveFounderSelectedPlan } from "@/lib/plan-registry";
import { resolvePlatformSkillActivation } from "@/lib/platform-skill-activation";
import { AgentExecutionPolicyError, canAccessAgentSeat, validateAgentExecutionConfiguration, validateAgentExecutionRequest } from "@/lib/agent-execution-policy";
import { getDurableKillSwitchStatus } from "@/lib/agent-passport/durable-kill-switch-store";
import { readAgentResponseCheckpoint } from "@/lib/agent-execution-checkpoint";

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
  orgId?: string | null;
  seatCode: string;
  displayName?: string;
  description?: string;
  skillName: string;
  config?: Record<string, unknown>;
}

/**
 * Create a new agent seat with a specific skill assignment.
 * Seat codes must be unique per user.
 */
export async function createAgentSeat(params: CreateAgentSeatParams): Promise<AgentSeat> {
  let config: ReturnType<typeof validateAgentExecutionConfiguration>;
  try {
    config = validateAgentExecutionConfiguration(params.config);
  } catch (error) {
    if (error instanceof AgentExecutionPolicyError) throw new AgentCoordinatorError(error.message, error.code);
    throw error;
  }
  const skillActivation = await resolvePlatformSkillActivation(params.skillName);
  if (!skillActivation.allowed) {
    if (skillActivation.reason === "invalid_skill_name" || skillActivation.reason === "not_publishable" || skillActivation.reason === "skill_not_found") {
      throw new AgentCoordinatorError("Choose a published skill with a verified registry artifact.", "SKILL_NOT_EXECUTABLE");
    }
    throw new AgentCoordinatorError("Skill publication status could not be verified. No agent seat was created.", "SKILL_PUBLICATION_UNVERIFIED");
  }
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

  let agentSeat: AgentSeat;
  try {
    agentSeat = await prisma.agentSeat.create({
      data: {
        userId: params.userId,
        orgId: params.orgId ?? null,
        seatCode: params.seatCode,
        displayName: params.displayName?.trim() || null,
        description: params.description?.trim() || null,
        skillName: skillActivation.skillName,
        config: config as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AgentCoordinatorError("An agent seat with this designation already exists for the organization owner.", "SEAT_CODE_EXISTS");
    }
    throw error;
  }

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
  const memberships = await prisma.orgMembership.findMany({
    where: { userId, joinedAt: { not: null } },
    select: { orgId: true },
  });
  const orgIds = memberships.map((membership) => membership.orgId);
  const seats = await prisma.agentSeat.findMany({
    where: orgIds.length > 0
      ? { status: "active", OR: [{ userId }, { orgId: { in: orgIds } }] }
      : { userId, status: "active" },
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
    orgId: seat.orgId,
    seatCode: seat.seatCode,
    displayName: seat.displayName,
    description: seat.description,
    status: seat.status,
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
  const seat = await prisma.agentSeat.findUnique({ where: { id: agentId } });
  if (!seat || seat.status !== "active") return null;
  return await hasOrganizationAgentAccess(seat, userId) ? seat : null;
}

async function hasOrganizationAgentAccess(
  agent: { userId: string; orgId: string | null },
  userId: string,
  privilegedOnly = false,
): Promise<boolean> {
  if (!agent.orgId) return canAccessAgentSeat(agent, userId, null, privilegedOnly);

  const membership = await prisma.orgMembership.findUnique({
    where: { userId_orgId: { userId, orgId: agent.orgId } },
    select: { role: true, joinedAt: true },
  });
  return canAccessAgentSeat(agent, userId, membership, privilegedOnly);
}

/** Archive a seat without deleting its execution history. */
export async function setAgentSeatStatus(
  agentId: string,
  userId: string,
  status: "active" | "archived",
): Promise<AgentSeat> {
  const seat = await prisma.agentSeat.findUnique({ where: { id: agentId } });
  if (!seat || !(await hasOrganizationAgentAccess(seat, userId, true))) {
    throw new AgentCoordinatorError("Agent seat not found or access denied.", "SEAT_NOT_FOUND");
  }

  if (seat.status === status) return seat;

  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${agentId}))`);
    const currentSeat = await transaction.agentSeat.findUnique({ where: { id: agentId } });
    if (!currentSeat || currentSeat.orgId !== seat.orgId || currentSeat.userId !== seat.userId) {
      throw new AgentCoordinatorError("Agent seat not found or access denied.", "SEAT_NOT_FOUND");
    }

    if (status === "archived") {
      const activeExecution = await transaction.agentExecution.findFirst({
        where: { agentId, status: { in: [...AGENT_EXECUTION_ACTIVE_STATUSES] } },
        select: { id: true },
      });
      if (activeExecution) {
        throw new AgentCoordinatorError("Finish, resume, or terminate active executions before archiving this agent.", "SEAT_HAS_RUNNING_EXECUTIONS");
      }
    }

    return transaction.agentSeat.update({ where: { id: agentId }, data: { status } });
  });
}

/**
 * Legacy delete operation now archives a seat, preserving its execution history.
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

  if (!(await hasOrganizationAgentAccess(seat, userId, true))) {
    throw new AgentCoordinatorError("Only the agent owner or an organization owner/admin can remove this seat.", "FORBIDDEN");
  }

  // Check for running executions
  const runningExecution = await prisma.agentExecution.findFirst({
    where: {
      agentId,
      status: { in: [...AGENT_EXECUTION_ACTIVE_STATUSES] },
    },
  });

  if (runningExecution) {
    throw new AgentCoordinatorError(
      "Cannot archive this agent while it has active executions. Finish or terminate them first.",
      "SEAT_HAS_RUNNING_EXECUTIONS"
    );
  }

  await setAgentSeatStatus(agentId, userId, "archived");
}

// ── Agent Execution Management ───────────────────────────────────────────────

export interface StartExecutionParams {
  agentId: string;
  userId: string;
  input: Record<string, unknown>;
  consentExternalProcessing: boolean;
}

/**
 * Start a new execution on an agent seat.
 * Creates execution record and triggers background job via Inngest.
 */
export async function startExecution(
  params: StartExecutionParams
): Promise<AgentExecution> {
  try {
    validateAgentExecutionRequest(params.input, params.consentExternalProcessing);
  } catch (error) {
    if (error instanceof AgentExecutionPolicyError) throw new AgentCoordinatorError(error.message, error.code);
    throw error;
  }
  // Verify ownership
  const seat = await getAgentSeat(params.agentId, params.userId);
  if (!seat) {
    throw new AgentCoordinatorError(
      "Agent seat not found or access denied.",
      "SEAT_NOT_FOUND"
    );
  }

  const skillActivation = await resolvePlatformSkillActivation(seat.skillName);
  if (!skillActivation.allowed) {
    if (skillActivation.reason === "invalid_skill_name" || skillActivation.reason === "not_publishable" || skillActivation.reason === "skill_not_found") {
      throw new AgentCoordinatorError("The agent's assigned skill is not currently executable.", "SKILL_NOT_EXECUTABLE");
    }
    throw new AgentCoordinatorError("Skill publication status could not be verified. No agent run was queued or quota consumed.", "SKILL_PUBLICATION_UNVERIFIED");
  }
  const skill = skillActivation.artifact.skill;
  let killSwitchStatus: Awaited<ReturnType<typeof getDurableKillSwitchStatus>>;
  try {
    killSwitchStatus = await getDurableKillSwitchStatus({
      capability: [skill.skillName, "agent.execute"],
      agentId: seat.id,
      tenantId: seat.orgId ?? seat.userId,
    });
  } catch {
    throw new AgentCoordinatorError(
      "Emergency-control status could not be verified. No agent run was queued.",
      "KILL_SWITCH_CHECK_FAILED",
    );
  }
  if (killSwitchStatus.blocked) {
    throw new AgentCoordinatorError(
      "An administrator emergency control is active for this agent execution. No run was queued.",
      "KILL_SWITCH_ACTIVE",
    );
  }
  try {
    validateAgentExecutionConfiguration(seat.config);
  } catch (error) {
    if (error instanceof AgentExecutionPolicyError) throw new AgentCoordinatorError(error.message, error.code);
    throw error;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new AgentCoordinatorError("Anthropic is not configured for agent execution. No run was queued and no quota was consumed.", "MODEL_PROVIDER_NOT_CONFIGURED");
  }

  const account = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      accountStatus: true,
      platformOwnership: { select: { id: true } },
      founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
      subscription: {
        select: {
          id: true,
          plan: true,
          status: true,
          paymentProvider: true,
          paymentSubscriptionId: true,
          currentPeriodEnd: true,
        },
      },
      accessOverrides: {
        where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { plan: true },
      },
    },
  });
  if (!account || !isAccountActive(account.accountStatus)) {
    throw new AgentCoordinatorError("The requesting account is inactive or unavailable.", "ACCOUNT_INACTIVE");
  }

  await expireOneOffPaystackPeriodIfNeeded(account.subscription);
  const purchasedPlan = effectivePlanAfterOneOffPaystackExpiry(account.subscription);
  const overridePlan = account.accessOverrides[0]?.plan;
  const founderAccess = Boolean(account.platformOwnership);
  const founderSelection = account.founderSubscriptionSelection
    ? {
        plan: account.founderSubscriptionSelection.selectedPlan,
        startsAt: account.founderSubscriptionSelection.startsAt,
        endsAt: account.founderSubscriptionSelection.endsAt,
      }
    : null;
  const plan: Plan = founderAccess
    ? resolveFounderSelectedPlan(purchasedPlan, overridePlan, founderSelection)
    : resolveEffectivePlan(purchasedPlan, overridePlan);

  let execution: AgentExecution;
  let consumedEntitlement: EntitlementResult | undefined;
  const quotaContext: QuotaCheckContext = {
    userId: params.userId,
    plan,
    orgId: seat.orgId,
    skillAccessLevel: skillActivation.accessLevel,
    skillName: skill.skillName,
    founderAccess,
    source: "agent",
  };
  try {
    execution = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ lock_acquired: string }>>`
        SELECT pg_advisory_xact_lock(hashtext(${params.agentId}))::text AS lock_acquired
      `;

      const currentSeat = await transaction.agentSeat.findUnique({
        where: { id: params.agentId },
        select: { status: true },
      });
      if (currentSeat?.status !== "active") {
        throw new AgentCoordinatorError("This agent is archived or unavailable. No execution was created.", "SEAT_NOT_FOUND");
      }

      const existingExecution = await transaction.agentExecution.findFirst({
        where: {
          agentId: params.agentId,
          status: { in: [...AGENT_EXECUTION_ACTIVE_STATUSES] },
        },
        select: { id: true },
      });
      if (existingExecution) {
        throw new AgentCoordinatorError(
          "Agent already has an active execution. Wait for it to finish, resume it, or terminate it first.",
          "EXECUTION_ALREADY_RUNNING",
        );
      }

      const quota = await consumeEntitlement(quotaContext, transaction);
      if (!quota.allowed) {
        throw new AgentCoordinatorError(
          quota.reason === "rate_limit_exceeded"
            ? "The daily skill activation quota has been reached. No agent execution was created."
            : "The account plan does not include this skill. No agent execution was created.",
          quota.reason === "rate_limit_exceeded" ? "SKILL_QUOTA_EXCEEDED" : "SKILL_ENTITLEMENT_DENIED",
        );
      }
      consumedEntitlement = quota;

      return transaction.agentExecution.create({
        data: {
          agentId: params.agentId,
          status: "pending",
          input: params.input as Prisma.InputJsonValue,
          logs: [] as Prisma.InputJsonValue,
          metadata: {
            provider: "anthropic",
            dataClassification: "internal",
            externalProcessingConsentAt: new Date().toISOString(),
            consentedByUserId: params.userId,
          } as Prisma.InputJsonValue,
          workflowId: null,
          runId: null,
        },
      });
    });
  } catch (error) {
    if (error instanceof EntitlementQuotaUnavailableError) {
      throw new AgentCoordinatorError("Could not verify the daily skill quota. No agent execution was created.", "QUOTA_UNAVAILABLE");
    }
    throw error;
  }

  await recordConsumedEntitlementSideEffects(quotaContext, consumedEntitlement);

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
          orgId: true,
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
  if (!(await hasOrganizationAgentAccess(execution.agent, userId))) {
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
  const seat = await prisma.agentSeat.findUnique({ where: { id: agentId } });
  if (!seat || !(await hasOrganizationAgentAccess(seat, userId))) {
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
 * Request a pause for a running execution.
 * The active provider call is not interrupted; the worker acknowledges the pause
 * after that call finishes and transitions the record from "pausing" to "paused".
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
        select: { userId: true, orgId: true },
      },
    },
  });

  if (!execution || !(await hasOrganizationAgentAccess(execution.agent, userId, true))) {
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
      status: "pausing",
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

/** Resume by reusing a durable provider response when one was saved, otherwise replaying the original input. */
export async function resumeExecution(
  executionId: string,
  userId: string
): Promise<AgentExecution> {
  const execution = await prisma.agentExecution.findUnique({
    where: { id: executionId },
    include: {
      agent: {
        select: { id: true, userId: true, orgId: true, skillName: true, config: true },
      },
    },
  });

  if (!execution || !(await hasOrganizationAgentAccess(execution.agent, userId, true))) {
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
  if (isAgentExecutionManualRetryBlocked(metadata)) {
    throw new AgentCoordinatorError(
      "This execution is blocked from automatic resume because its provider response could not be verified or saved. Review the execution and start a new run only if repeating the provider call is acceptable.",
      "RESPONSE_CHECKPOINT_FAILED",
    );
  }
  if (!isAgentPauseAcknowledged(execution.status, metadata)) {
    throw new AgentCoordinatorError(
      "The worker has not confirmed that this execution is paused yet. Check status again before restarting it.",
      "PAUSE_NOT_ACKNOWLEDGED"
    );
  }
  const resumeMetadata = { ...metadata };
  delete resumeMetadata.pauseAcknowledgedAt;
  const savedResponse = readAgentResponseCheckpoint(execution.metadata, execution.output);
  if (savedResponse.kind === "invalid") {
    throw new AgentCoordinatorError(
      "The saved provider response checkpoint is incomplete or unsupported. The execution was not restarted to avoid an unexpected duplicate provider call.",
      "EXECUTION_CHECKPOINT_INVALID",
    );
  }

  const changed = await prisma.agentExecution.updateMany({
    where: { id: executionId, status: "paused" },
    data: {
      status: "pending",
      pausedReason: null,
      completedAt: null,
      ...(savedResponse.kind === "none" ? { output: Prisma.DbNull } : {}),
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
 * Terminate a pending or paused execution immediately. A running execution enters
 * "terminating" until the worker observes the request, aborts an active provider
 * request, and confirms the terminal state.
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
        select: { userId: true, orgId: true },
      },
    },
  });

  if (!execution || !(await hasOrganizationAgentAccess(execution.agent, userId, true))) {
    throw new AgentCoordinatorError(
      "Execution not found or access denied.",
      "EXECUTION_NOT_FOUND"
    );
  }

  if (!(AGENT_EXECUTION_TERMINATABLE_STATUSES as readonly string[]).includes(execution.status)) {
    throw new AgentCoordinatorError(
      `Cannot terminate execution with status "${execution.status}". Only pending/running/pausing/paused executions can be terminated.`,
      "INVALID_EXECUTION_STATUS"
    );
  }

  let changed = await prisma.agentExecution.updateMany({
    where: { id: executionId, status: { in: ["pending", "paused"] } },
    data: {
      status: "terminated",
      completedAt: new Date(),
      metadata: {
        ...(execution.metadata as any || {}),
        terminationReason: reason || "User-initiated termination",
      } as any,
    },
  });
  if (changed.count === 0) {
    changed = await prisma.agentExecution.updateMany({
      where: { id: executionId, status: { in: ["running", "pausing"] } },
      data: {
        status: "terminating",
        pausedReason: reason || "User-initiated termination; waiting for the worker to abort the active provider request.",
        completedAt: null,
        metadata: {
          ...(execution.metadata as Record<string, unknown> | null || {}),
          terminationReason: reason || "User-initiated termination",
        } as any,
      },
    });
  }
  if (!changed.count) {
    throw new AgentCoordinatorError("Execution changed state before termination was applied.", "INVALID_EXECUTION_STATUS");
  }

  return await prisma.agentExecution.findUniqueOrThrow({ where: { id: executionId } });
}
