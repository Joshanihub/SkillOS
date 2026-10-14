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

import { putCasBlob } from "./cas-storage";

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

// ── Phase 16: Automated Behavioral Drift Containment Circuit Breaker ──────────

export interface AnomalyReactiveContainment {
  agentId: string;
  triggeredAt: string;
  actionTaken: "NONE" | "CAPABILITY_FREEZE" | "TENANT_QUARANTINE";
  reason: string;
  anomalyScore: number;
  flags: string[];
  casUri?: string;
}

/**
 * Evaluates agent behavior and automatically triggers a reactive kill-switch containment
 * when anomaly score breaches the critical threshold (default >= 0.70).
 */
export async function evaluateAndEnforceContainment(
  agentId: string,
  baseline: BaselineProfile,
  options?: {
    currentTime?: number;
    threshold?: number;
    anchorToCas?: boolean;
    onContainmentAction?: (action: AnomalyReactiveContainment) => Promise<void>;
  }
): Promise<{
  assessment: AnomalyAssessment;
  containment: AnomalyReactiveContainment;
}> {
  const assessment = evaluateAgentBehavior(agentId, baseline, options?.currentTime);
  const threshold = options?.threshold ?? 0.7;

  let actionTaken: "NONE" | "CAPABILITY_FREEZE" | "TENANT_QUARANTINE" = "NONE";
  let reason = "Behavioral telemetry within nominal boundaries.";

  if (assessment.anomalyScore >= threshold) {
    if (
      assessment.flags.some(
        (f) => f.includes("UNREGISTERED_CAPABILITIES") || f.includes("RESOURCE_NAMESPACE_DRIFT")
      )
    ) {
      actionTaken = "TENANT_QUARANTINE";
      reason = `Critical behavioral drift detected: ${assessment.flags.join("; ")}`;
    } else {
      actionTaken = "CAPABILITY_FREEZE";
      reason = `Burst rate or failure anomaly detected: ${assessment.flags.join("; ")}`;
    }
  }

  const containment: AnomalyReactiveContainment = {
    agentId,
    triggeredAt: new Date(options?.currentTime ?? Date.now()).toISOString(),
    actionTaken,
    reason,
    anomalyScore: assessment.anomalyScore,
    flags: assessment.flags,
  };

  if (actionTaken !== "NONE" && options?.onContainmentAction) {
    try {
      await options.onContainmentAction(containment);
    } catch (err) {
      console.warn(`[ANOMALY-SENTRY] Warning: containment callback error:`, err);
    }
  }

  if (options?.anchorToCas !== false && actionTaken !== "NONE") {
    try {
      const casRef = await putCasBlob(JSON.stringify(containment, null, 2), {
        contentType: "application/json",
        cloudPush: true,
      });
      containment.casUri = casRef.uri;
    } catch (err) {
      console.warn(`[ANOMALY-SENTRY] Warning: failed to anchor containment to CAS:`, err);
    }
  }

  return { assessment, containment };
}

/**
 * Resets the in-memory window store (for testing).
 */
export function resetWindowStoreForTesting(): void {
  windowStore.clear();
}
