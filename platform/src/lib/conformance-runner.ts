/**
 * Conformance declaration receipt.
 * Client-submitted properties are retained for review but never treated as
 * empirical evidence that a tool behaves securely or correctly.
 */

import { sha256 } from "@/lib/agent-passport/crypto";

export type ConformanceStatus = "UNVERIFIED" | "UNAVAILABLE";

export interface ToolDefinitionTarget {
  name: string;
  authRequirement?: string;
  sideEffectClass?: string;
  hasEvidence?: boolean;
  handlesUnavailable?: boolean;
  recordsPolicy?: boolean;
}

export interface ConformanceEvaluationResult {
  toolName: string;
  evaluatedAt: string;
  overallStatus: ConformanceStatus;
  checks: {
    authentication: ConformanceStatus;
    sideEffectDeclared: ConformanceStatus;
    evidenceEmitted: ConformanceStatus;
    unavailableHandled: ConformanceStatus;
    policyDecisionRecorded: ConformanceStatus;
  };
  submittedDeclarations: Omit<ToolDefinitionTarget, "name">;
  evidence: {
    executionAttempted: false;
    providerReachabilityChecked: false;
    tenantIsolationChecked: false;
    note: string;
  };
  metrics: {
    evaluatedChecks: 0;
    totalChecks: number;
    conformanceScore: null;
  };
  declarationDigest: string;
  digestMeaning: string;
}

export async function evaluateToolConformance(
  target: ToolDefinitionTarget,
): Promise<ConformanceEvaluationResult> {
  if (!target.name.trim()) throw new TypeError("Tool name must not be empty.");

  const evaluatedAt = new Date().toISOString();
  const claims = {
    authRequirement: target.authRequirement,
    sideEffectClass: target.sideEffectClass,
    hasEvidence: target.hasEvidence,
    handlesUnavailable: target.handlesUnavailable,
    recordsPolicy: target.recordsPolicy,
  };
  const declarationDigest = await sha256(JSON.stringify({ toolName: target.name, evaluatedAt, claims }));
  const unavailableChecks = {
    authentication: "UNAVAILABLE" as const,
    sideEffectDeclared: "UNAVAILABLE" as const,
    evidenceEmitted: "UNAVAILABLE" as const,
    unavailableHandled: "UNAVAILABLE" as const,
    policyDecisionRecorded: "UNAVAILABLE" as const,
  };

  return {
    toolName: target.name,
    evaluatedAt,
    overallStatus: "UNVERIFIED",
    checks: unavailableChecks,
    submittedDeclarations: claims,
    evidence: {
      executionAttempted: false,
      providerReachabilityChecked: false,
      tenantIsolationChecked: false,
      note: "Submitted declarations were not executed or independently verified. A digest detects changes to this receipt only; it is not a signature, attestation, or conformance proof.",
    },
    metrics: {
      evaluatedChecks: 0,
      totalChecks: Object.keys(unavailableChecks).length,
      conformanceScore: null,
    },
    declarationDigest,
    digestMeaning: "SHA-256 digest of the submitted declaration and evaluation timestamp; not proof of behavior.",
  };
}
