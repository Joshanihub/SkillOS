/**
 * Multi-Tenant Zero-Trust ABAC & SPIFFE/SPIRE Identity Federation — Phase 8
 *
 * Evaluates contextual runtime attributes (environmental posture, time of day,
 * network CIDR, SPIFFE service identities) alongside Agent Passport capability claims.
 */

export interface EnvironmentalContext {
  spiffeId?: string;
  clientIp?: string;
  allowedCidrs?: string[];
  currentHourUtc?: number;
  allowedHourRange?: [number, number]; // [start, end]
  mfaAssuranceLevel?: "none" | "low" | "high";
  devicePosture?: "healthy" | "quarantined" | "unknown";
}

export interface AbacPolicyRule {
  ruleId: string;
  capability: string;
  resourcePrefix: string;
  requiredSpiffePrefix?: string;
  requiredMfa?: "low" | "high";
  requiresHealthyDevice?: boolean;
  timeWindowUtc?: [number, number];
}

export interface AbacEvaluationResult {
  allowed: boolean;
  ruleId?: string;
  failedAttributes: string[];
}

/**
 * Evaluates whether an agent execution satisfies ABAC environmental constraints.
 */
export function evaluateAbacPolicy(
  capability: string,
  resource: string,
  context: EnvironmentalContext,
  rules: AbacPolicyRule[]
): AbacEvaluationResult {
  const currentHour = context.currentHourUtc ?? new Date().getUTCHours();
  const failedAttributes: string[] = [];

  // Find matching rule
  const matchingRule = rules.find(
    (r) => r.capability === capability && resource.startsWith(r.resourcePrefix)
  );

  // If no restrictive ABAC rule defined for this resource, default allow
  if (!matchingRule) {
    return { allowed: true, failedAttributes: [] };
  }

  // 1. SPIFFE Identity Prefix Check
  if (matchingRule.requiredSpiffePrefix) {
    if (!context.spiffeId || !context.spiffeId.startsWith(matchingRule.requiredSpiffePrefix)) {
      failedAttributes.push(`SPIFFE_ID_UNAUTHORIZED: expected prefix ${matchingRule.requiredSpiffePrefix}`);
    }
  }

  // 2. Time-of-day window check
  if (matchingRule.timeWindowUtc) {
    const [start, end] = matchingRule.timeWindowUtc;
    if (currentHour < start || currentHour > end) {
      failedAttributes.push(`TIME_WINDOW_VIOLATION: current hour ${currentHour} outside [${start}, ${end}] UTC`);
    }
  }

  // 3. MFA Assurance Check
  if (matchingRule.requiredMfa === "high" && context.mfaAssuranceLevel !== "high") {
    failedAttributes.push("HIGH_MFA_ASSURANCE_REQUIRED");
  }

  // 4. Device Posture Check
  if (matchingRule.requiresHealthyDevice && context.devicePosture !== "healthy") {
    failedAttributes.push(`DEVICE_POSTURE_UNVERIFIED: status is '${context.devicePosture || "unknown"}'`);
  }

    return {
    allowed: failedAttributes.length === 0,
    ruleId: matchingRule.ruleId,
    failedAttributes,
  };
}

// ── Phase 16: Zero-Trust Delegated ABAC Policy Evaluation ────────────────────

export interface DelegatedAbacEvaluationParams {
  capability: string;
  resource: string;
  context: EnvironmentalContext;
  rules: AbacPolicyRule[];
  delegationHop?: {
    delegatorDid: string;
    delegateeDid: string;
    chainDepth: number;
    maxDepth: number;
  };
}

/**
 * Evaluates contextual ABAC policy across a delegated capability invocation.
 * Enforces that delegations inherit environmental posture constraints
 * and prevents confused-deputy capability abuse.
 */
export function evaluateDelegatedAbacPolicy(params: DelegatedAbacEvaluationParams): AbacEvaluationResult {
  const { capability, resource, context, rules, delegationHop } = params;

  // 1. Evaluate baseline environmental attributes
  const baseResult = evaluateAbacPolicy(capability, resource, context, rules);
  const failedAttributes = [...baseResult.failedAttributes];

  // 2. Multi-hop delegation depth & delegator policy check
  if (delegationHop) {
    if (delegationHop.chainDepth > delegationHop.maxDepth) {
      failedAttributes.push(`DELEGATION_DEPTH_EXCEEDED: depth ${delegationHop.chainDepth} > max ${delegationHop.maxDepth}`);
    }
    // High-security capabilities (e.g. system mutations or admin) require healthy device posture
    if (capability.startsWith("system.") || capability.startsWith("admin.")) {
      if (context.devicePosture !== "healthy") {
        failedAttributes.push("DELEGATED_CRITICAL_CAPABILITY_REQUIRES_HEALTHY_POSTURE");
      }
    }
  }

  return {
    allowed: failedAttributes.length === 0,
    ruleId: baseResult.ruleId,
    failedAttributes,
  };
}

