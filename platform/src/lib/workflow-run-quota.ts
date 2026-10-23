import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export const MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY = 50;

export type WorkflowRunQuotaResult =
  | { allowed: true }
  | { allowed: false; reason: string };

export class WorkflowRunQuotaUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("Workflow run quota could not be verified because the quota store is unavailable.", { cause });
    this.name = "WorkflowRunQuotaUnavailableError";
  }
}

export function utcDayStart(now: Date): Date {
  if (Number.isNaN(now.getTime())) {
    throw new TypeError("Quota check time must be a valid date.");
  }
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

export function createWorkflowRunQuotaChecker(
  countRuns: (userId: string, createdAtOrAfter: Date) => Promise<number>,
  now: () => Date = () => new Date(),
): (userId: string) => Promise<WorkflowRunQuotaResult> {
  return async (userId) => {
    if (typeof userId !== "string" || userId.trim().length === 0) {
      throw new TypeError("A user ID is required to check the workflow run quota.");
    }

    let count: number;
    try {
      count = await countRuns(userId, utcDayStart(now()));
    } catch (error) {
      throw new WorkflowRunQuotaUnavailableError(error);
    }

    if (!Number.isSafeInteger(count) || count < 0) {
      throw new WorkflowRunQuotaUnavailableError(new TypeError("Quota store returned an invalid run count."));
    }

    if (count >= MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY) {
      return {
        allowed: false,
        reason: `Daily workflow run limit reached (${MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY} runs per day). Resets at midnight UTC.`,
      };
    }

    return { allowed: true };
  };
}

export type QuotaBoundWorkflowRunCreateData = Prisma.WorkflowRunCreateArgs["data"];

export type QuotaBoundWorkflowRun = Prisma.WorkflowRunGetPayload<{ include: { events: true } }>;

export type QuotaBoundWorkflowRunResult =
  | { allowed: true; run: QuotaBoundWorkflowRun }
  | { allowed: false; reason: string };

/**
 * Creates a workflow run only after atomically reserving the owner's UTC-day
 * quota. The transaction-scoped PostgreSQL lock serializes all SDK, REST, and
 * MCP callers for the same owner and day before counting and inserting.
 *
 * Failure modes:
 * - Empty owner or owner mismatch: TypeError, no transaction starts.
 * - Quota storage/lock failure: WorkflowRunQuotaUnavailableError, no run commits.
 * - At or above the daily cap: returns allowed=false, no run is inserted.
 * - Run insert failure: propagates the database error and rolls back the count path.
 */
export async function createWorkflowRunWithinQuota(input: {
  userId: string;
  createData: QuotaBoundWorkflowRunCreateData;
  now?: Date;
  prepareRun?: (transaction: Prisma.TransactionClient) => Promise<void>;
}): Promise<QuotaBoundWorkflowRunResult> {
  if (typeof input.userId !== "string" || input.userId.trim().length === 0) {
    throw new TypeError("A user ID is required to reserve the workflow run quota.");
  }
  if (input.createData.initiatedBy !== input.userId) {
    throw new TypeError("Workflow run quota owner must match the run initiator.");
  }

  const dayStart = utcDayStart(input.now ?? new Date());
  return prisma.$transaction(async (transaction) => {
    let currentRunCount: number;
    try {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtext(${input.userId}),
          hashtext(${dayStart.toISOString()})
        )
      `;
      currentRunCount = await transaction.workflowRun.count({
        where: {
          initiatedBy: input.userId,
          createdAt: { gte: dayStart },
        },
      });
    } catch (error) {
      throw new WorkflowRunQuotaUnavailableError(error);
    }

    if (!Number.isSafeInteger(currentRunCount) || currentRunCount < 0) {
      throw new WorkflowRunQuotaUnavailableError(new TypeError("Quota store returned an invalid run count."));
    }
    if (currentRunCount >= MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY) {
      return {
        allowed: false,
        reason: `Daily workflow run limit reached (${MAX_WORKFLOW_RUNS_PER_USER_PER_UTC_DAY} runs per day). Resets at midnight UTC.`,
      };
    }

    await input.prepareRun?.(transaction);
    const run = await transaction.workflowRun.create({ data: input.createData, include: { events: true } });
    return { allowed: true, run };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
