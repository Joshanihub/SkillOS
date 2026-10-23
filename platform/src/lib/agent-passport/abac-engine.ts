/**
 * Pure ABAC rule evaluator for internal experiments and tests.
 *
 * This helper does not authenticate its context values and does not enforce a
 * decision on a protected operation. Do not use it as a production
 * authorization boundary; the HTTP endpoint remains unavailable until trusted
 * identity and enforcement are integrated.
 */

export interface EnvironmentalContext {
  spiffeId?: string;
  currentHourUtc?: number;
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

function matchesResourcePrefix(resource: string, prefix: string): boolean {
  if (resource === prefix) return true;
  if (prefix.endsWith(':') || prefix.endsWith('/')) return resource.startsWith(prefix);
  return resource.startsWith(`${prefix}:`) || resource.startsWith(`${prefix}/`);
}

export function evaluateAbacPolicy(
  capability: string,
  resource: string,
  context: EnvironmentalContext,
  rules: AbacPolicyRule[],
): AbacEvaluationResult {
  const matchingRules = rules
    .filter((rule) => rule.capability === capability && matchesResourcePrefix(resource, rule.resourcePrefix))
    .sort((left, right) => right.resourcePrefix.length - left.resourcePrefix.length);
  const matchingRule = matchingRules[0];

  if (!matchingRule) {
    return { allowed: false, failedAttributes: ["NO_MATCHING_POLICY"] };
  }

  if (matchingRules[1]?.resourcePrefix.length === matchingRule.resourcePrefix.length) {
    return { allowed: false, ruleId: matchingRule.ruleId, failedAttributes: ["AMBIGUOUS_POLICY"] };
  }

  const failedAttributes: string[] = [];
  if (matchingRule.requiredSpiffePrefix && !context.spiffeId?.startsWith(matchingRule.requiredSpiffePrefix)) {
    failedAttributes.push("SPIFFE_ID_PREFIX_MISMATCH");
  }

  if (matchingRule.timeWindowUtc) {
    const [start, end] = matchingRule.timeWindowUtc;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 23 || start > end) {
      failedAttributes.push("INVALID_POLICY_TIME_WINDOW");
    } else {
      const currentHour = context.currentHourUtc ?? new Date().getUTCHours();
      if (!Number.isInteger(currentHour) || currentHour < 0 || currentHour > 23) {
        failedAttributes.push("INVALID_CONTEXT_TIME");
      } else if (currentHour < start || currentHour > end) {
        failedAttributes.push("TIME_WINDOW_VIOLATION");
      }
    }
  }

  if (matchingRule.requiredMfa === "high" && context.mfaAssuranceLevel !== "high") {
    failedAttributes.push("HIGH_MFA_ASSURANCE_REQUIRED");
  } else if (matchingRule.requiredMfa === "low" && context.mfaAssuranceLevel !== "low" && context.mfaAssuranceLevel !== "high") {
    failedAttributes.push("MFA_ASSURANCE_REQUIRED");
  }

  if (matchingRule.requiresHealthyDevice && context.devicePosture !== "healthy") {
    failedAttributes.push("HEALTHY_DEVICE_REQUIRED");
  }

  return {
    allowed: failedAttributes.length === 0,
    ruleId: matchingRule.ruleId,
    failedAttributes,
  };
}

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

export function evaluateDelegatedAbacPolicy(params: DelegatedAbacEvaluationParams): AbacEvaluationResult {
  const { capability, resource, context, rules, delegationHop } = params;
  const baseResult = evaluateAbacPolicy(capability, resource, context, rules);
  const failedAttributes = [...baseResult.failedAttributes];

  if (delegationHop) {
    if (!Number.isInteger(delegationHop.chainDepth) || !Number.isInteger(delegationHop.maxDepth) ||
        delegationHop.chainDepth < 1 || delegationHop.maxDepth < 1) {
      failedAttributes.push("DELEGATION_DEPTH_INVALID");
    } else if (delegationHop.chainDepth > delegationHop.maxDepth) {
      failedAttributes.push("DELEGATION_DEPTH_EXCEEDED");
    }
    if ((capability.startsWith("system.") || capability.startsWith("admin.")) && context.devicePosture !== "healthy") {
      failedAttributes.push("DELEGATED_CRITICAL_CAPABILITY_REQUIRES_HEALTHY_POSTURE");
    }
  }

  return {
    allowed: failedAttributes.length === 0,
    ruleId: baseResult.ruleId,
    failedAttributes,
  };
}
