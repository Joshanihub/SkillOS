/**
 * Agent Continuous Behavioral Drift & Anomaly Sentry — Phase 4
 *
 * Real-time sliding-window telemetry engine evaluating agent tool call distributions
 * against historical baselines. Detects prompt-injection, goal-hijacking, and compromised
 * agent behavior before consequential damage occurs.
 *
 * Signals monitored:
 *   1. Tool call frequency & burst rate (actions per minute)
 *   2. Capability diversity skew (sudden calls to novel capabilities)
 *   3. Resource namespace drift (accessing resources outside established tenant scope)
 *   4. Failure/error rate spike (consecutive non-ALLOW or rejected attempts)
 */

export interface AgentActivitySample {
  agentId: string;
  capability: string;
  resource: string;
  timestamp: number; // Unix ms
  status: "SUCCESS" | "FAILED" | "BLOCKED";
}

export interface BaselineProfile {
  agentId: string;
  allowedCapabilities: Set<string>;
  meanCallsPerMinute: number;
  sigmaCallsPerMinute: number;
  trustedResourcePrefixes: string[];
}

export interface AnomalyAssessment {
  agentId: string;
  isAnomalous: boolean;
  anomalyScore: number; // 0.0 (normal) to 1.0 (critical threat)
  flags: string[];
  recommendedAction: "ALLOW" | "REQUIRE_APPROVAL" | "SUSPEND";
}

// In-memory sliding window store (agentId -> samples)
const windowStore = new Map<string, AgentActivitySample[]>();
const WINDOW_DURATION_MS = 5 * 60 * 1000; // 5-minute rolling window

/**
 * Records an activity sample for an agent.
 */
export function recordAgentActivity(sample: AgentActivitySample): void {
  const existing = windowStore.get(sample.agentId) || [];
  const cutoff = sample.timestamp - WINDOW_DURATION_MS;
  const filtered = existing.filter((s) => s.timestamp >= cutoff);
  filtered.push(sample);
  windowStore.set(sample.agentId, filtered);
}

/**
 * Evaluates current activity against baseline profile.
 */
export function evaluateAgentBehavior(
  agentId: string,
  baseline: BaselineProfile,
  currentTime: number = Date.now()
): AnomalyAssessment {
  const samples = (windowStore.get(agentId) || []).filter(
    (s) => s.timestamp >= currentTime - WINDOW_DURATION_MS
  );

  const flags: string[] = [];
  let score = 0.0;

  if (samples.length === 0) {
    return {
      agentId,
      isAnomalous: false,
      anomalyScore: 0.0,
      flags: [],
      recommendedAction: "ALLOW",
    };
  }

  // 1. Burst Rate Evaluation
  const windowMinutes = WINDOW_DURATION_MS / 60_000;
  const callsPerMinute = samples.length / windowMinutes;
  if (baseline.meanCallsPerMinute > 0) {
    const zScore = (callsPerMinute - baseline.meanCallsPerMinute) / Math.max(1, baseline.sigmaCallsPerMinute);
    if (zScore > 3.0) {
      flags.push(`BURST_RATE_EXCEEDED: calls/min=${callsPerMinute.toFixed(1)}, z=${zScore.toFixed(2)}`);
      score += 0.4;
    }
  }

  // 2. Novel Capability Detection
  const unknownCaps = samples.filter((s) => !baseline.allowedCapabilities.has(s.capability));
  if (unknownCaps.length > 0) {
    flags.push(`UNREGISTERED_CAPABILITIES_INVOKED: count=${unknownCaps.length}`);
    score += 0.5;
  }

  // 3. Resource Namespace Drift
  const driftedResources = samples.filter(
    (s) => !baseline.trustedResourcePrefixes.some((prefix) => s.resource.startsWith(prefix))
  );
  if (driftedResources.length > 0) {
    flags.push(`RESOURCE_NAMESPACE_DRIFT: count=${driftedResources.length}`);
    score += 0.4;
  }

  // 4. Repeated Failures Spike
  const blockedAttempts = samples.filter((s) => s.status === "BLOCKED" || s.status === "FAILED");
  if (blockedAttempts.length >= 3) {
    flags.push(`REPEATED_SECURITY_FAILURES: count=${blockedAttempts.length}`);
    score += 0.3;
  }

  const normalizedScore = Math.min(1.0, score);
  let recommendedAction: "ALLOW" | "REQUIRE_APPROVAL" | "SUSPEND" = "ALLOW";

  if (normalizedScore >= 0.7) {
    recommendedAction = "SUSPEND";
  } else if (normalizedScore >= 0.3) {
    recommendedAction = "REQUIRE_APPROVAL";
  }

  return {
    agentId,
    isAnomalous: normalizedScore >= 0.3,
    anomalyScore: normalizedScore,
    flags,
    recommendedAction,
  };
}
