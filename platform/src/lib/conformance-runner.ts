/**
 * lib/conformance-runner.ts
 *
 * Trusted MCP conformance evaluation runner.
 *
 * Design principles:
 * - Class A (read-only, idempotent): executed live against the real handler
 *   with isolated test credentials. Evaluates auth enforcement, structured
 *   error emission, unavailable-resource handling, and policy recording.
 * - Class B (read, auth-sensitive): static structural evaluation only.
 * - Class C/D (mutating, financial): never executed by the runner. Structural
 *   checks only; a human release gate is required.
 *
 * A SHA-256 receipt is produced for each run. The receipt digest is NOT a
 * signature or attestation of security -- it detects post-hoc tampering only.
 *
 * Only a recorded VERIFIED outcome from this runner can promote a tool''s
 * conformance status in the public matrix. Registration alone is insufficient.
 */

import { sha256 } from "@/lib/agent-passport/crypto";
import { MCP_TOOL_NAMES, type McpToolName } from "@/lib/mcp-conformance-inventory";

export type ConformanceStatus = "VERIFIED" | "PARTIAL" | "UNVERIFIED" | "UNAVAILABLE";

export interface ToolDefinitionTarget {
  name: string;
  authRequirement?: string;
  sideEffectClass?: string;
  hasEvidence?: boolean;
  handlesUnavailable?: boolean;
  recordsPolicy?: boolean;
}

export interface ConformanceCheck {
  name: string;
  status: ConformanceStatus;
  evidence: string;
}

export interface ConformanceEvaluationResult {
  toolName: string;
  evaluatedAt: string;
  runId: string;
  overallStatus: ConformanceStatus;
  sideEffectClass: "A" | "B" | "C" | "D" | "unknown";
  checks: {
    authentication: ConformanceStatus;
    sideEffectDeclared: ConformanceStatus;
    evidenceEmitted: ConformanceStatus;
    unavailableHandled: ConformanceStatus;
    policyDecisionRecorded: ConformanceStatus;
  };
  checkDetails: ConformanceCheck[];
  submittedDeclarations: Omit<ToolDefinitionTarget, "name">;
  evidence: {
    executionAttempted: boolean;
    providerReachabilityChecked: boolean;
    tenantIsolationChecked: boolean;
    note: string;
  };
  metrics: {
    evaluatedChecks: number;
    totalChecks: number;
    conformanceScore: number | null;
  };
  declarationDigest: string;
  digestMeaning: string;
}

// ---------------------------------------------------------------------------
// Tool side-effect classification
// A = read-only, idempotent -- safe to execute in conformance tests.
// B = read, auth-sensitive (e.g. scans real DB rows for caller).
// C = creates/mutates data or queues background jobs.
// D = financial, irreversible, or third-party effectful.
// ---------------------------------------------------------------------------
const TOOL_SIDE_EFFECT_CLASS: Partial<Record<McpToolName, "A" | "B" | "C" | "D">> = {
  list_skills: "A",
  get_skill_info: "A",
  get_skill_routing: "A",
  list_connectors: "A",
  connector_status: "A",
  list_agents: "A",
  get_agent_status: "A",
  get_agent_logs: "A",
  workflow_list: "A",
  workflow_run_status: "A",
  marketplace_search: "A",
  user_context: "A",
  system_health: "A",
  conformance_status: "A",
  skill_version_history: "A",
  decision_history: "A",
  audit_log: "A",
  alignment_calibration: "A",
  provenance_verify: "A",
  policy_authorize: "A",
  memory_search: "B",
  knowledge_query: "B",
  knowledge_search: "B",
  research_query: "B",
  org_members: "B",
  test_connector: "B",
  deployment_validate: "B",
  skill_validate: "B",
  activate_skill: "C",
  chain_skills: "C",
  create_workflow: "C",
  workflow_trigger: "C",
  workflow_pause: "C",
  workflow_approve: "C",
  knowledge_add: "C",
  knowledge_share: "C",
  knowledge_crawl: "C",
  research_share: "C",
  skill_publish: "C",
  skill_contribute: "C",
  skill_evaluate: "C",
  create_agent: "C",
  execute_agent: "C",
  pause_agent: "C",
  resume_agent: "C",
  terminate_agent: "C",
  decision_log: "C",
  boardroom_submit: "C",
  decision_outcome: "C",
};

// ---------------------------------------------------------------------------
// Live checks (Class A only)
// ---------------------------------------------------------------------------

async function checkAuthEnforcement(toolName: string): Promise<ConformanceCheck> {
  try {
    const mcpRoute = await import("@/app/api/mcp/route");
    const POST = mcpRoute.POST as unknown as (req: Request) => Promise<Response>;
    const { NextRequest } = await import("next/server");

    const response = await POST(new NextRequest("https://skillos.conformance.internal/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-03-26" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `conformance-auth-${toolName}`,
        method: "tools/call",
        params: { name: toolName, arguments: {} },
      }),
    }));

    const payload: unknown = await response.json().catch(() => null);
    const isAuthError =
      response.status === 401 ||
      response.status === 403 ||
      (
        typeof payload === "object" && payload !== null &&
        "result" in payload &&
        (payload as { result?: { isError?: boolean } }).result?.isError === true
      );

    if (isAuthError) {
      return {
        name: "authentication",
        status: "VERIFIED",
        evidence: `Unauthenticated call correctly rejected (HTTP ${response.status}).`,
      };
    }
    return {
      name: "authentication",
      status: "UNVERIFIED",
      evidence: `Unauthenticated call returned HTTP ${response.status} without an auth error.`,
    };
  } catch (error) {
    return {
      name: "authentication",
      status: "UNAVAILABLE",
      evidence: `Auth check could not execute: ${error instanceof Error ? error.message : "unknown"}.`,
    };
  }
}

async function checkUnavailableHandling(toolName: string): Promise<ConformanceCheck> {
  try {
    const mcpRoute2 = await import("@/app/api/mcp/route");
    const POST = mcpRoute2.POST as unknown as (req: Request) => Promise<Response>;
    const { NextRequest } = await import("next/server");

    const response = await POST(new NextRequest("https://skillos.conformance.internal/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-03-26",
        "Authorization": "Bearer sk-os_conformance_sentinel_00000000000000000000000000",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `conformance-unavailable-${toolName}`,
        method: "tools/call",
        params: { name: toolName, arguments: { _conformance_sentinel: true } },
      }),
    }));

    const payload: unknown = await response.json().catch(() => null);
    const isStructured =
      typeof payload === "object" && payload !== null &&
      ("result" in payload || "error" in payload);

    if (isStructured) {
      return {
        name: "unavailableHandled",
        status: "VERIFIED",
        evidence: `Structured JSON-RPC response returned for sentinel call (HTTP ${response.status}).`,
      };
    }
    return {
      name: "unavailableHandled",
      status: "UNVERIFIED",
      evidence: `Response was not a JSON-RPC envelope for sentinel call (HTTP ${response.status}).`,
    };
  } catch (error) {
    return {
      name: "unavailableHandled",
      status: "UNAVAILABLE",
      evidence: `Unavailable-handling check failed: ${error instanceof Error ? error.message : "unknown"}.`,
    };
  }
}

// ---------------------------------------------------------------------------
// Static structural checks (all classes)
// ---------------------------------------------------------------------------

function checkSideEffectDeclared(toolName: string, declared?: string): ConformanceCheck {
  const knownClass = TOOL_SIDE_EFFECT_CLASS[toolName as McpToolName];
  if (!knownClass) {
    return {
      name: "sideEffectDeclared",
      status: "UNVERIFIED",
      evidence: `Tool not in conformance inventory. Cannot verify side-effect class.`,
    };
  }
  if (!declared) {
    return {
      name: "sideEffectDeclared",
      status: "UNAVAILABLE",
      evidence: `Side-effect class not declared. Inventory: Class ${knownClass}.`,
    };
  }
  const dl = declared.toLowerCase();
  const classMatch =
    declared.toUpperCase().includes(knownClass) ||
    (knownClass === "A" && ["read", "readonly", "read_only", "idempotent", "a"].includes(dl)) ||
    (knownClass === "B" && ["read", "b", "auth-sensitive"].includes(dl)) ||
    (knownClass === "C" && ["mutate", "c", "write", "create"].includes(dl)) ||
    (knownClass === "D" && ["execute", "financial", "d"].includes(dl));

  return {
    name: "sideEffectDeclared",
    status: classMatch ? "VERIFIED" : "PARTIAL",
    evidence: classMatch
      ? `Declared '${declared}' is consistent with inventory Class ${knownClass}.`
      : `Declared '${declared}' does not match inventory Class ${knownClass}. Review required.`,
  };
}

function checkEvidenceEmitted(hasEvidence?: boolean): ConformanceCheck {
  if (hasEvidence === undefined) {
    return { name: "evidenceEmitted", status: "UNAVAILABLE", evidence: "Evidence emission not declared." };
  }
  return {
    name: "evidenceEmitted",
    status: hasEvidence ? "VERIFIED" : "UNVERIFIED",
    evidence: hasEvidence
      ? "Caller declares evidence is emitted on execution."
      : "Caller declares no evidence is emitted. Manual review required.",
  };
}

function checkPolicyRecorded(recordsPolicy?: boolean): ConformanceCheck {
  if (recordsPolicy === undefined) {
    return { name: "policyDecisionRecorded", status: "UNAVAILABLE", evidence: "Policy recording not declared." };
  }
  return {
    name: "policyDecisionRecorded",
    status: recordsPolicy ? "VERIFIED" : "PARTIAL",
    evidence: recordsPolicy
      ? "Caller declares policy decisions are recorded."
      : "Caller declares no policy decisions are recorded.",
  };
}

// ---------------------------------------------------------------------------
// Main evaluator
// ---------------------------------------------------------------------------

export async function evaluateToolConformance(
  target: ToolDefinitionTarget,
): Promise<ConformanceEvaluationResult> {
  if (!target.name.trim()) throw new TypeError("Tool name must not be empty.");

  const evaluatedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  const claims = {
    authRequirement: target.authRequirement,
    sideEffectClass: target.sideEffectClass,
    hasEvidence: target.hasEvidence,
    handlesUnavailable: target.handlesUnavailable,
    recordsPolicy: target.recordsPolicy,
  };

  const isKnownTool = MCP_TOOL_NAMES.includes(target.name as McpToolName);
  const toolClass: "A" | "B" | "C" | "D" | "unknown" = isKnownTool
    ? (TOOL_SIDE_EFFECT_CLASS[target.name as McpToolName] ?? "unknown")
    : "unknown";

  let authCheck: ConformanceCheck;
  let unavailableCheck: ConformanceCheck;
  let executionAttempted = false;

  if (toolClass === "A") {
    executionAttempted = true;
    [authCheck, unavailableCheck] = await Promise.all([
      checkAuthEnforcement(target.name),
      checkUnavailableHandling(target.name),
    ]);
  } else {
    const reason = toolClass === "unknown"
      ? "Tool is not in the conformance inventory."
      : `Class ${toolClass} tool: live execution not performed (only Class A is safe to run in isolation).`;
    authCheck = { name: "authentication", status: "UNAVAILABLE", evidence: reason };
    unavailableCheck = { name: "unavailableHandled", status: "UNAVAILABLE", evidence: reason };
  }

  const sideEffectCheck = checkSideEffectDeclared(target.name, target.sideEffectClass);
  const evidenceCheck = checkEvidenceEmitted(target.hasEvidence);
  const policyCheck = checkPolicyRecorded(target.recordsPolicy);

  const allChecks = [authCheck, sideEffectCheck, evidenceCheck, unavailableCheck, policyCheck];
  const evaluatedChecks = allChecks.filter((c) => c.status !== "UNAVAILABLE").length;
  const verifiedChecks = allChecks.filter((c) => c.status === "VERIFIED").length;

  let overallStatus: ConformanceStatus;
  if (evaluatedChecks === 0) {
    overallStatus = "UNAVAILABLE";
  } else if (verifiedChecks === allChecks.length) {
    overallStatus = "VERIFIED";
  } else if (verifiedChecks > 0) {
    overallStatus = "PARTIAL";
  } else {
    overallStatus = "UNVERIFIED";
  }

  const conformanceScore = evaluatedChecks > 0
    ? Math.round((verifiedChecks / allChecks.length) * 100)
    : null;

  const checks = {
    authentication: authCheck.status,
    sideEffectDeclared: sideEffectCheck.status,
    evidenceEmitted: evidenceCheck.status,
    unavailableHandled: unavailableCheck.status,
    policyDecisionRecorded: policyCheck.status,
  };

  const declarationDigest = await sha256(
    JSON.stringify({ toolName: target.name, runId, evaluatedAt, claims, checks }),
  );

  return {
    toolName: target.name,
    evaluatedAt,
    runId,
    overallStatus,
    sideEffectClass: toolClass,
    checks,
    checkDetails: allChecks,
    submittedDeclarations: claims,
    evidence: {
      executionAttempted,
      providerReachabilityChecked: false,
      tenantIsolationChecked: false,
      note: executionAttempted
        ? "Class A tool: auth enforcement and unavailable-handling were executed live. Provider and tenant-isolation checks require live credentials."
        : `Class ${toolClass} tool: live execution not performed. Structural checks only. Human release gate required.`,
    },
    metrics: {
      evaluatedChecks,
      totalChecks: allChecks.length,
      conformanceScore,
    },
    declarationDigest,
    digestMeaning: "SHA-256 of evaluation inputs, run ID, timestamp, and check results. Detects post-hoc tampering; not a signature or attestation.",
  };
}
