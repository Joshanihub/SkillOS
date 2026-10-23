/**
 * SkillOS Labs Inc — Egress Policy Helper
 *
 * These checks apply only to call paths that invoke this helper. They are not
 * operating-system network isolation or proof that every outbound path is covered.
 *
 * Policy invariants:
 * 1. "Inference selection is a performance/capability decision. Data egress is a security decision.
 *     The former must never override the latter."
 * 2. "Restricted data MUST NOT cross an unapproved trust boundary, regardless of which execution path,
 *     adapter, fallback mechanism, error handler, telemetry system, or future provider is invoked."
 * 3. Egress Monotonicity Law:
 *     EffectiveClassification(output) >= EffectiveClassification(input).
 *     Security classification may ONLY escalate, never downgrade.
 * 4. Absence of Security Metadata:
 *     Do NOT default unknown classification to public. Treat unknown as conservative (internal)
 *     and fail-closed for remote unapproved destinations.
 * 5. No Implicit Trust Expansion:
 *     A component may not gain a broader egress permission merely because execution has moved
 *     to another layer, adapter, fallback, worker, agent, tool, or process. Every transition
 *     inherits the restriction unless an explicit, policy-authorized transformation occurs.
 */

import type { ModelAdapter, ModelRequest, ModelResponse } from "../adapters";

export type DataClassification = "public" | "internal" | "confidential" | "restricted";

export const CLASSIFICATION_PRECEDENCE: Record<DataClassification, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};

export type TrustBoundary =
  | "local_device"          // Intended local execution; this helper cannot verify runtime isolation
  | "enterprise_vpc"        // Intended private endpoint; this helper cannot attest endpoint ownership
  | "public_hosted_cloud"   // Third-party frontier AI API (OpenAI, Anthropic, Google, etc.)
  | "telemetry_logging";    // Internal metrics, audit logs, error reporting

export class SecurityEgressViolationError extends Error {
  public readonly classification: DataClassification;
  public readonly attemptedDestination: TrustBoundary;
  public readonly blockedAt: string;

  constructor(
    message: string,
    classification: DataClassification,
    attemptedDestination: TrustBoundary,
    blockedAt = "EgressPolicyBoundary"
  ) {
    super(message);
    this.name = "SecurityEgressViolationError";
    this.classification = classification;
    this.attemptedDestination = attemptedDestination;
    this.blockedAt = blockedAt;
  }
}

/** Standard safe operational telemetry keys that may be logged without exposing customer payloads */
const SAFE_TELEMETRY_KEYS = new Set([
  "tokensUsed",
  "latencyMs",
  "model",
  "statusCode",
  "executionMode",
  "errorType",
  "timestamp",
  "classification",
  "_redacted_for_privacy",
  "durationMs",
  "status",
]);

export class EgressPolicyBoundary {
  /**
   * Egress Monotonicity Law:
   * Escalates classification such that EffectiveClassification(output) >= EffectiveClassification(input).
   * Classification may ONLY escalate, never downgrade.
   */
  static escalateClassification(
    current: DataClassification,
    incoming: DataClassification
  ): DataClassification {
    const currentRank = CLASSIFICATION_PRECEDENCE[current] ?? 1;
    const incomingRank = CLASSIFICATION_PRECEDENCE[incoming] ?? 1;
    return incomingRank > currentRank ? incoming : current;
  }

  /**
   * Resolves effective classification across declared and detected sensitivity.
   * If metadata is absent, treats conservatively as "internal" (never defaults to "public").
   */
  static resolveEffectiveClassification(
    declared?: unknown,
    detected?: unknown,
    defaultIfAbsent: DataClassification = "internal"
  ): DataClassification {
    const normalize = (val: unknown): DataClassification | undefined => {
      if (typeof val === "string" && val in CLASSIFICATION_PRECEDENCE) {
        return val as DataClassification;
      }
      return undefined;
    };

    const declaredNorm = normalize(declared);
    const detectedNorm = normalize(detected);

    if (declared != null && !declaredNorm) {
      throw new SecurityEgressViolationError(
        "DATA EGRESS BLOCKED: Invalid declared classification metadata.",
        defaultIfAbsent,
        "public_hosted_cloud",
        "EgressPolicyBoundary.resolveEffectiveClassification",
      );
    }
    if (detected != null && !detectedNorm) {
      throw new SecurityEgressViolationError(
        "DATA EGRESS BLOCKED: Invalid detected-sensitivity metadata.",
        defaultIfAbsent,
        "public_hosted_cloud",
        "EgressPolicyBoundary.resolveEffectiveClassification",
      );
    }

    if (!declaredNorm && !detectedNorm) {
      return defaultIfAbsent;
    }

    if (declaredNorm && !detectedNorm) return declaredNorm;
    if (!declaredNorm && detectedNorm) return detectedNorm;

    return this.escalateClassification(declaredNorm!, detectedNorm!);
  }

  /**
   * No Implicit Trust Expansion Invariant:
   * Asserts that when execution transitions from an upstream component to a downstream component
   * (e.g. Router -> Adapter -> Fallback -> Worker -> Tool), the downstream component does not
   * implicitly downgrade or expand trust without explicit authorization.
   */
  static verifyHopTransition(
    upstreamClassification: DataClassification,
    downstreamClassification: DataClassification
  ): void {
    const upstreamRank = CLASSIFICATION_PRECEDENCE[upstreamClassification] ?? 1;
    const downstreamRank = CLASSIFICATION_PRECEDENCE[downstreamClassification] ?? 1;
    if (downstreamRank < upstreamRank) {
      throw new SecurityEgressViolationError(
        `IMPLICIT TRUST EXPANSION FORBIDDEN: Downstream hop attempted to downgrade classification from '${upstreamClassification}' to '${downstreamClassification}'. Execution transitions must preserve or escalate security classification.`,
        upstreamClassification,
        "public_hosted_cloud",
        "EgressPolicyBoundary.verifyHopTransition"
      );
    }
  }

  /**
   * Evaluates if data of a specific classification is permitted to cross a given trust boundary.
   * Throws SecurityEgressViolationError if the boundary is violated.
   *
   * Invariant: Absence of security metadata fails closed on public hosted cloud.
   */
  static assertEgressAllowed(
    classification?: unknown,
    destination: TrustBoundary = "public_hosted_cloud",
    authorization: { privateEndpointAllowlisted?: boolean } = {},
  ): void {
    const isClassification = (value: unknown): value is DataClassification =>
      typeof value === "string" && Object.prototype.hasOwnProperty.call(CLASSIFICATION_PRECEDENCE, value);

    // Absence of security metadata: Fail closed for remote unapproved destinations
    if (!classification) {
      if (destination === "public_hosted_cloud") {
        throw new SecurityEgressViolationError(
          "DATA EGRESS BLOCKED: Absence of security metadata. Unclassified data cannot cross external public cloud boundaries without explicit public classification.",
          "internal",
          destination
        );
      }
    }

    if (classification != null && !isClassification(classification)) {
      throw new SecurityEgressViolationError(
        "DATA EGRESS BLOCKED: Invalid classification metadata.",
        "internal",
        destination,
      );
    }

    const effective: DataClassification = classification == null ? "internal" : classification;

    const confidentialEndpointAuthorized = effective === "confidential"
      && destination === "enterprise_vpc"
      && authorization.privateEndpointAllowlisted === true;

    if ((effective === "confidential" || effective === "restricted") &&
        (destination === "local_device" || destination === "enterprise_vpc") &&
        !confidentialEndpointAuthorized) {
      throw new SecurityEgressViolationError(
        "DATA EGRESS BLOCKED: This process cannot verify the requested local or private-network isolation boundary.",
        effective,
        destination,
      );
    }

    if (effective === "restricted") {
      if (destination === "public_hosted_cloud") {
        throw new SecurityEgressViolationError(
          "DATA EGRESS BLOCKED: Restricted documents must never cross external public cloud boundaries, regardless of adapter or execution path.",
          effective,
          destination
        );
      }
      if (destination === "telemetry_logging") {
        throw new SecurityEgressViolationError(
          "DATA EGRESS BLOCKED: Raw restricted data must never be captured in telemetry, logging, or error reporting.",
          effective,
          destination
        );
      }
    }

    if (effective === "confidential") {
      if (destination === "public_hosted_cloud") {
        throw new SecurityEgressViolationError(
          "DATA EGRESS BLOCKED: Confidential organizational data requires explicit local or private enterprise execution.",
          effective,
          destination
        );
      }
    }
  }

  /**
   * Enforces fail-closed isolation when a local model is unavailable.
   * "Local model unavailable → execution unavailable."
   * NEVER "Local model unavailable → fallback to hosted."
   */
  static handleLocalUnavailable(classification: DataClassification = "internal"): void {
    if (classification === "restricted" || classification === "confidential") {
      throw new SecurityEgressViolationError(
        "LOCAL MODEL UNAVAILABLE: Local execution failed or is unavailable for confidential/restricted data. Egress policy forbids falling back to public hosted cloud.",
        classification,
        "public_hosted_cloud",
        "EgressPolicyBoundary.handleLocalUnavailable"
      );
    }
  }

  /**
   * Wraps any ModelAdapter with an authoritative, independent egress enforcement barrier.
   * Even if a caller accidentally bypasses the router, the adapter itself will block the call.
   */
  static wrapWithEgressGuard(
    adapter: ModelAdapter,
    destination: TrustBoundary = "public_hosted_cloud"
  ): ModelAdapter {
    return {
      id: `${adapter.id}:egress_guarded`,
      provider: adapter.provider,
      defaultModel: adapter.defaultModel,
      isConfigured: () => adapter.isConfigured(),
      execute: async (request: ModelRequest): Promise<ModelResponse> => {
        const declaredClassification = request.metadata?.classification;
        const detectedSensitivity = request.metadata?.detectedSensitivity;
        const isClassification = (value: unknown): value is DataClassification =>
          typeof value === "string" && Object.prototype.hasOwnProperty.call(CLASSIFICATION_PRECEDENCE, value);

        if (declaredClassification != null && !isClassification(declaredClassification)) {
          throw new SecurityEgressViolationError(
            "DATA EGRESS BLOCKED: Invalid declared classification metadata.",
            "internal",
            destination,
            "EgressPolicyBoundary.wrapWithEgressGuard",
          );
        }
        if (detectedSensitivity != null && !isClassification(detectedSensitivity)) {
          throw new SecurityEgressViolationError(
            "DATA EGRESS BLOCKED: Invalid detected-sensitivity metadata.",
            "internal",
            destination,
            "EgressPolicyBoundary.wrapWithEgressGuard",
          );
        }

        // A missing classification must reach the fail-closed policy check;
        // do not promote absence to "public" just because this is a model call.
        if (declaredClassification == null && detectedSensitivity == null) {
          EgressPolicyBoundary.assertEgressAllowed(undefined, destination);
        }

        // Resolve effective classification enforcing monotonicity.
        const classification = EgressPolicyBoundary.resolveEffectiveClassification(
          declaredClassification,
          detectedSensitivity,
        );

        // Assert egress boundary before delegating to the underlying adapter
        EgressPolicyBoundary.assertEgressAllowed(classification, destination);

        // Sanitize request metadata to prevent accidental prompt payload leakage
        const sanitizedMetadata = this.sanitizeMetadata(request.metadata, classification);
        const sanitizedRequest: ModelRequest = {
          ...request,
          metadata: {
            ...(sanitizedMetadata || {}),
            classification,
          },
        };

        return adapter.execute(sanitizedRequest);
      },
    };
  }

  /**
   * Returns a recursively redacted payload for callers that choose to log it.
   * This does not intercept logging; callers must use the returned value.
   */
  static sanitizeForTelemetry<T extends Record<string, unknown>>(
    payload: T,
    classification: DataClassification = "internal"
  ): Record<string, unknown> {
    if (classification === "restricted" || classification === "confidential") {
      const seen = new WeakSet();
      if (payload && typeof payload === "object") {
        seen.add(payload);
      }

      function deepSanitize(val: unknown): unknown {
        if (val === null || val === undefined) return val;
        if (typeof val === "number" || typeof val === "boolean") return val;
        if (typeof val === "string") return "[REDACTED_BY_EGRESS_POLICY]";

        if (typeof val === "object") {
          if (seen.has(val as object)) {
            return "[CIRCULAR_REF_REDACTED]";
          }
          seen.add(val as object);

          if (Array.isArray(val)) {
            return val.map((item) => deepSanitize(item));
          }

          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
            if (SAFE_TELEMETRY_KEYS.has(k)) {
              if (v !== null && typeof v === "object" && !Array.isArray(v)) {
                out[k] = deepSanitize(v);
              } else {
                out[k] = v;
              }
            } else if (v !== null && typeof v === "object") {
              out[k] = deepSanitize(v);
            } else {
              out[k] = "[REDACTED_BY_EGRESS_POLICY]";
            }
          }
          return out;
        }

        return "[REDACTED_BY_EGRESS_POLICY]";
      }

      const sanitized: Record<string, unknown> = {
        _redacted_for_privacy: true,
        classification,
        timestamp: new Date().toISOString(),
      };

      for (const [key, value] of Object.entries(payload)) {
        if (SAFE_TELEMETRY_KEYS.has(key)) {
          sanitized[key] = value;
        } else {
          sanitized[key] = deepSanitize(value);
        }
      }

      return sanitized;
    }

    return payload;
  }

  /**
   * Scrubs error messages and stack traces to ensure sensitive payloads never leak via unhandled exceptions.
   */
  static scrubError(err: unknown, classification: DataClassification = "internal"): Error {
    if (classification === "restricted" || classification === "confidential") {
      const originalName = err instanceof Error ? err.name : "Error";
      const scrubbed = new Error(
        `[SECURITY_EGRESS_SCRUBBED] An error occurred during processing of ${classification} data. Raw message redacted to prevent trust boundary leakage.`
      );
      scrubbed.name = originalName;
      return scrubbed;
    }
    return err instanceof Error ? err : new Error(String(err));
  }

  /**
   * Customer-Facing Error Masking:
   * Masks internal egress errors to prevent architectural or classification leakage to untrusted end-users.
   */
  static toUserFacingMessage(err: unknown): string {
    if (err instanceof SecurityEgressViolationError) {
      return "This task cannot be completed in the currently available execution environment.";
    }
    return "An unexpected execution error occurred. Please verify configuration or retry.";
  }

  private static sanitizeMetadata(
    metadata?: Record<string, unknown>,
    classification: DataClassification = "internal"
  ): Record<string, unknown> | undefined {
    if (!metadata) return undefined;
    if (classification === "restricted" || classification === "confidential") {
      return {
        classification,
        timestamp: metadata.timestamp || new Date().toISOString(),
      };
    }
    return metadata;
  }
}
