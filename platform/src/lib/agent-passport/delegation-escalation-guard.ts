/**
 * SkillOS Labs Inc — Capability Delegation Escalation Guard (FS-44)
 *
 * Enforces strict mathematical monotonicity across delegated agent passports.
 * Prevents confused-deputy attacks, permission laundering, and unauthorized
 * scope expansions in multi-agent swarm delegation hierarchies.
 *
 * Invariants:
 * 1. Capabilities: Child capabilities must be a strict subset or equal to parent capabilities (C_child ⊆ C_parent).
 * 2. Resources: Child resource scopes must be contained within parent resource scopes.
 * 3. Expiration: Child passport expiration must not exceed parent expiration (exp_child <= exp_parent).
 * 4. Spend Limits: Child spend limit must not exceed parent spend limit (spend_child <= spend_parent).
 * 5. Actions: Child maximum allowed actions must not exceed parent maximum actions (actions_child <= actions_parent).
 */

import type { PassportClaims, PassportConstraints } from "./types";

export type EscalationViolationCode =
  | "CAPABILITY_ESCALATION"
  | "RESOURCE_ESCALATION"
  | "EXPIRY_ESCALATION"
  | "SPEND_LIMIT_ESCALATION"
  | "ACTION_LIMIT_ESCALATION";

export interface DelegationValidationResult {
  valid: boolean;
  violations: Array<{
    code: EscalationViolationCode;
    reason: string;
    target: string;
  }>;
}

export class DelegationEscalationGuard {
  /**
   * Evaluates a child delegation request against a verified parent passport.
   * Fails closed if any privilege escalation is detected.
   */
  public static validateDelegation(
    parentClaims: PassportClaims,
    childRequest: {
      capabilities: string[];
      resources: string[];
      expiresAt: number | Date;
      constraints?: Partial<PassportConstraints>;
    }
  ): DelegationValidationResult {
    const violations: DelegationValidationResult["violations"] = [];

    // 1. Capability Monotonicity (C_child ⊆ C_parent)
    const parentCaps = new Set(parentClaims.capabilities);
    const parentHasWildcard = parentCaps.has("*") || parentCaps.has("all");

    for (const cap of childRequest.capabilities) {
      if (!parentHasWildcard && !parentCaps.has(cap)) {
        // Check wildcard prefixes e.g. "repository.*" covers "repository.read"
        const domainPrefix = cap.split(".")[0] + ".*";
        if (!parentCaps.has(domainPrefix)) {
          violations.push({
            code: "CAPABILITY_ESCALATION",
            reason: `Capability '${cap}' is not granted in the parent passport`,
            target: cap,
          });
        }
      }
    }

    // 2. Resource Scope Monotonicity
    const parentResources = parentClaims.resources;
    const parentWildcardResource = parentResources.includes("*") || parentResources.includes("all");

    for (const childRes of childRequest.resources) {
      if (parentWildcardResource) continue;

      const isContained = parentResources.some((parentRes) => {
        if (parentRes === childRes) return true;
        // Prefix matching for scoped resources e.g. "repository:org/*" covers "repository:org/repo"
        if (parentRes.endsWith("/*")) {
          const prefix = parentRes.slice(0, -1);
          return childRes.startsWith(prefix);
        }
        return false;
      });

      if (!isContained) {
        violations.push({
          code: "RESOURCE_ESCALATION",
          reason: `Resource '${childRes}' is outside the parent passport's authorized resource scope`,
          target: childRes,
        });
      }
    }

    // 3. Expiration Monotonicity (exp_child <= exp_parent)
    const parentExpSeconds = parentClaims.exp;
    const childExpSeconds =
      typeof childRequest.expiresAt === "number"
        ? Math.floor(childRequest.expiresAt > 1e11 ? childRequest.expiresAt / 1000 : childRequest.expiresAt)
        : Math.floor(childRequest.expiresAt.getTime() / 1000);

    if (childExpSeconds > parentExpSeconds) {
      violations.push({
        code: "EXPIRY_ESCALATION",
        reason: `Child passport expiration (${new Date(childExpSeconds * 1000).toISOString()}) exceeds parent expiration (${new Date(parentExpSeconds * 1000).toISOString()})`,
        target: childExpSeconds.toString(),
      });
    }

    // 4. Spend Limit Monotonicity
    if (parentClaims.constraints.maxSpend) {
      const parentMaxSpend = parseFloat(parentClaims.constraints.maxSpend.amount);
      const childMaxSpend = childRequest.constraints?.maxSpend
        ? parseFloat(childRequest.constraints.maxSpend.amount)
        : null;

      if (childMaxSpend === null || childMaxSpend > parentMaxSpend) {
        violations.push({
          code: "SPEND_LIMIT_ESCALATION",
          reason: `Child spend limit (${childMaxSpend ?? "unlimited"}) exceeds parent spend cap ($${parentMaxSpend} ${parentClaims.constraints.maxSpend.currency})`,
          target: childMaxSpend ? childMaxSpend.toString() : "unbounded",
        });
      }
    }

    // 5. Action Count Limit Monotonicity
    if (parentClaims.constraints.maxActions !== undefined) {
      const parentMaxActions = parentClaims.constraints.maxActions;
      const childMaxActions = childRequest.constraints?.maxActions;

      if (childMaxActions === undefined || childMaxActions > parentMaxActions) {
        violations.push({
          code: "ACTION_LIMIT_ESCALATION",
          reason: `Child max actions (${childMaxActions ?? "unlimited"}) exceeds parent max actions (${parentMaxActions})`,
          target: childMaxActions ? childMaxActions.toString() : "unbounded",
        });
      }
    }

    return {
      valid: violations.length === 0,
      violations,
    };
  }
}

