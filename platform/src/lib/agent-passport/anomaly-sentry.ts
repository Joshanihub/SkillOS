/**
 * Read-only anomaly assessment over persisted AgentExecution records.
 *
 * This module only evaluates execution volume and success/failure outcomes. It
 * does not inspect prompts, tool capabilities, or resource namespaces, and it
 * does not apply containment actions.
 */

export const ANOMALY_BASELINE_WINDOW_DAYS = 30;
export const ANOMALY_RECENT_OUTCOME_WINDOW_HOURS = 24;
export const ANOMALY_BURST_WINDOW_MINUTES = 5;
export const ANOMALY_MIN_BASELINE_OUTCOMES = 10;
export const ANOMALY_MIN_RECENT_FAILURE_OUTCOMES = 5;
export const ANOMALY_MIN_BURST_EXECUTIONS = 5;
export const ANOMALY_MIN_FAILURE_RATE = 0.8;
export const ANOMALY_MIN_FAILURE_RATE_INCREASE = 0.4;
export const ANOMALY_BURST_BASELINE_MULTIPLIER = 10;

export interface AgentExecutionAnomalyCounts {
  baselineExecutionStartCount: number;
  baselineSuccessCount: number;
  baselineFailureCount: number;
  recentSuccessCount: number;
  recentFailureCount: number;
  burstExecutionCount: number;
}

export type AgentExecutionAnomalyRecommendation =
  | "MANUAL_REVIEW"
  | "NO_SIGNAL_IN_CHECKED_METRICS"
  | "INSUFFICIENT_DATA";

export interface AgentExecutionAnomalyAssessment {
  agentId: string;
  evidenceStatus: "SUFFICIENT" | "INSUFFICIENT";
  isAnomalous: boolean | null;
  flags: string[];
  recommendedAction: AgentExecutionAnomalyRecommendation;
  metrics: {
    baseline: {
      windowDays: number;
      executionStartCount: number;
      successCount: number;
      failureCount: number;
      failureRate: number | null;
    };
    recentOutcomes: {
      windowHours: number;
      successCount: number;
      failureCount: number;
      failureRate: number | null;
    };
    burst: {
      windowMinutes: number;
      executionCount: number;
    };
  };
  evaluatedAt: string;
  assessmentScope: string;
  containmentApplied: false;
}

const ASSESSMENT_SCOPE =
  "Persisted execution volume and success/failure outcomes only. Prompts, tool capabilities, resource namespaces, and containment actions are not evaluated.";

function validateCounts(counts: AgentExecutionAnomalyCounts): void {
  for (const [name, value] of Object.entries(counts)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError(`${name} must be a non-negative safe integer.`);
    }
  }
}

function failureRate(successCount: number, failureCount: number): number | null {
  const total = successCount + failureCount;
  return total === 0 ? null : failureCount / total;
}

/** Evaluate database-derived counts without treating missing evidence as safe. */
export function evaluateAgentExecutionAnomalies(
  agentId: string,
  counts: AgentExecutionAnomalyCounts,
  evaluatedAt: Date = new Date(),
): AgentExecutionAnomalyAssessment {
  validateCounts(counts);
  if (!agentId.trim()) throw new TypeError("agentId must be non-empty.");
  if (!Number.isFinite(evaluatedAt.getTime())) throw new TypeError("evaluatedAt must be a valid date.");

  const baselineTotal = counts.baselineSuccessCount + counts.baselineFailureCount;
  const recentTotal = counts.recentSuccessCount + counts.recentFailureCount;
  const baselineFailureRate = failureRate(counts.baselineSuccessCount, counts.baselineFailureCount);
  const recentFailureRate = failureRate(counts.recentSuccessCount, counts.recentFailureCount);
  const evidenceIsSufficient = baselineTotal >= ANOMALY_MIN_BASELINE_OUTCOMES;

  const metrics: AgentExecutionAnomalyAssessment["metrics"] = {
    baseline: {
      windowDays: ANOMALY_BASELINE_WINDOW_DAYS,
      executionStartCount: counts.baselineExecutionStartCount,
      successCount: counts.baselineSuccessCount,
      failureCount: counts.baselineFailureCount,
      failureRate: baselineFailureRate,
    },
    recentOutcomes: {
      windowHours: ANOMALY_RECENT_OUTCOME_WINDOW_HOURS,
      successCount: counts.recentSuccessCount,
      failureCount: counts.recentFailureCount,
      failureRate: recentFailureRate,
    },
    burst: {
      windowMinutes: ANOMALY_BURST_WINDOW_MINUTES,
      executionCount: counts.burstExecutionCount,
    },
  };

  if (!evidenceIsSufficient || baselineFailureRate === null) {
    return {
      agentId,
      evidenceStatus: "INSUFFICIENT",
      isAnomalous: null,
      flags: [],
      recommendedAction: "INSUFFICIENT_DATA",
      metrics,
      evaluatedAt: evaluatedAt.toISOString(),
      assessmentScope: ASSESSMENT_SCOPE,
      containmentApplied: false,
    };
  }

  const flags: string[] = [];
  const baselineFiveMinuteExpected =
    (counts.baselineExecutionStartCount / (ANOMALY_BASELINE_WINDOW_DAYS * 24 * 60)) * ANOMALY_BURST_WINDOW_MINUTES;
  const burstThreshold = Math.max(
    ANOMALY_MIN_BURST_EXECUTIONS,
    baselineFiveMinuteExpected * ANOMALY_BURST_BASELINE_MULTIPLIER,
  );

  if (counts.burstExecutionCount >= burstThreshold) {
    flags.push("EXECUTION_BURST_ABOVE_HISTORICAL_BASELINE");
  }

  if (
    recentTotal >= ANOMALY_MIN_RECENT_FAILURE_OUTCOMES &&
    recentFailureRate !== null &&
    recentFailureRate >= ANOMALY_MIN_FAILURE_RATE &&
    recentFailureRate - baselineFailureRate >= ANOMALY_MIN_FAILURE_RATE_INCREASE
  ) {
    flags.push("RECENT_FAILURE_RATE_SPIKE");
  }

  const isAnomalous = flags.length > 0;
  return {
    agentId,
    evidenceStatus: "SUFFICIENT",
    isAnomalous,
    flags,
    recommendedAction: isAnomalous ? "MANUAL_REVIEW" : "NO_SIGNAL_IN_CHECKED_METRICS",
    metrics,
    evaluatedAt: evaluatedAt.toISOString(),
    assessmentScope: ASSESSMENT_SCOPE,
    containmentApplied: false,
  };
}
