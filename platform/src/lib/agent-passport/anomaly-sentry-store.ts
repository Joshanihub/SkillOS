import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ANOMALY_BASELINE_WINDOW_DAYS,
  ANOMALY_BURST_WINDOW_MINUTES,
  ANOMALY_RECENT_OUTCOME_WINDOW_HOURS,
  type AgentExecutionAnomalyCounts,
} from "./anomaly-sentry";

interface DatabaseAnomalyCounts {
  baselineExecutionStartCount: bigint;
  baselineSuccessCount: bigint;
  baselineFailureCount: bigint;
  recentSuccessCount: bigint;
  recentFailureCount: bigint;
  burstExecutionCount: bigint;
}

function toSafeCount(value: bigint): number {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError("Execution count is outside the supported integer range.");
  }
  return count;
}

/**
 * Read bounded outcome windows for one already-authorized agent seat.
 * Outcome rates use completedAt; burst detection uses startedAt.
 */
export async function readAgentExecutionAnomalyCounts(
  agentId: string,
  evaluatedAt: Date = new Date(),
): Promise<AgentExecutionAnomalyCounts> {
  if (!agentId.trim()) throw new TypeError("agentId must be non-empty.");
  if (!Number.isFinite(evaluatedAt.getTime())) throw new TypeError("evaluatedAt must be a valid date.");

  const now = evaluatedAt;
  const recentStart = new Date(now.getTime() - ANOMALY_RECENT_OUTCOME_WINDOW_HOURS * 60 * 60 * 1_000);
  const baselineStart = new Date(
    recentStart.getTime() - ANOMALY_BASELINE_WINDOW_DAYS * 24 * 60 * 60 * 1_000,
  );
  const burstStart = new Date(now.getTime() - ANOMALY_BURST_WINDOW_MINUTES * 60 * 1_000);

  const rows = await prisma.$queryRaw<DatabaseAnomalyCounts[]>(Prisma.sql`
    SELECT
      COUNT(*) FILTER (
        WHERE "startedAt" >= ${baselineStart}
          AND "startedAt" < ${recentStart}
      ) AS "baselineExecutionStartCount",
      COUNT(*) FILTER (
        WHERE "completedAt" >= ${baselineStart}
          AND "completedAt" < ${recentStart}
          AND "status" = 'success'
      ) AS "baselineSuccessCount",
      COUNT(*) FILTER (
        WHERE "completedAt" >= ${baselineStart}
          AND "completedAt" < ${recentStart}
          AND "status" = 'failed'
      ) AS "baselineFailureCount",
      COUNT(*) FILTER (
        WHERE "completedAt" >= ${recentStart}
          AND "completedAt" < ${now}
          AND "status" = 'success'
      ) AS "recentSuccessCount",
      COUNT(*) FILTER (
        WHERE "completedAt" >= ${recentStart}
          AND "completedAt" < ${now}
          AND "status" = 'failed'
      ) AS "recentFailureCount",
      COUNT(*) FILTER (
        WHERE "startedAt" >= ${burstStart}
          AND "startedAt" < ${now}
      ) AS "burstExecutionCount"
    FROM "AgentExecution"
    WHERE "agentId" = ${agentId}
      AND (
        ("completedAt" >= ${baselineStart} AND "completedAt" < ${now})
        OR ("startedAt" >= ${baselineStart} AND "startedAt" < ${now})
      )
  `);

  const result = rows[0];
  if (!result) throw new Error("Execution anomaly query returned no aggregate row.");

  return {
    baselineExecutionStartCount: toSafeCount(result.baselineExecutionStartCount),
    baselineSuccessCount: toSafeCount(result.baselineSuccessCount),
    baselineFailureCount: toSafeCount(result.baselineFailureCount),
    recentSuccessCount: toSafeCount(result.recentSuccessCount),
    recentFailureCount: toSafeCount(result.recentFailureCount),
    burstExecutionCount: toSafeCount(result.burstExecutionCount),
  };
}
