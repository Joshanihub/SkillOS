import { createHash } from "node:crypto";

interface WorkflowDefinitionRecord {
  [key: string]: unknown;
}

export interface WorkflowExecutionIdentity {
  /** The current owner is part of the reviewed execution authority. */
  userId: string;
  /** Organization ownership determines the quota and tenancy boundary. */
  orgId?: string | null;
  requiresApproval: boolean;
  triggerType: string;
  githubRepository?: string | null;
}

export interface WorkflowApprovalStamp {
  approvedAt: string;
  approvedBy: string;
  reason: string | null;
}

function parseWorkflowDefinition(serializedDefinition: string): WorkflowDefinitionRecord | null {
  try {
    const parsed: unknown = JSON.parse(serializedDefinition);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as WorkflowDefinitionRecord
      : null;
  } catch {
    return null;
  }
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const objectValue = value as Record<string, unknown>;
    const keys = Object.keys(objectValue).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function definitionWithoutApproval(serializedDefinition: string): WorkflowDefinitionRecord | null {
  const parsed = parseWorkflowDefinition(serializedDefinition);
  if (!parsed) return null;
  delete parsed.approvalGate;
  return parsed;
}

/** Fingerprint executable configuration while excluding the approval stamp itself. */
export function getWorkflowExecutionFingerprint(
  serializedDefinition: string,
  identity: WorkflowExecutionIdentity,
): string {
  const definition = definitionWithoutApproval(serializedDefinition);
  const fingerprintInput = definition
    ? {
      definition,
      userId: identity.userId,
      orgId: identity.orgId ?? null,
      requiresApproval: identity.requiresApproval,
      triggerType: identity.triggerType,
      githubRepository: identity.githubRepository ?? null,
    }
    : {
      rawDefinition: serializedDefinition,
      userId: identity.userId,
      orgId: identity.orgId ?? null,
      requiresApproval: identity.requiresApproval,
      triggerType: identity.triggerType,
      githubRepository: identity.githubRepository ?? null,
    };

  return createHash("sha256").update(canonicalJson(fingerprintInput)).digest("hex");
}

/** Persist an approval that is valid only for this exact workflow execution revision. */
export function createWorkflowApprovalDefinition(
  serializedDefinition: string,
  identity: WorkflowExecutionIdentity,
  stamp: WorkflowApprovalStamp,
): string | null {
  const definition = definitionWithoutApproval(serializedDefinition);
  if (!definition) return null;

  definition.approvalGate = {
    approved: true,
    approvedAt: stamp.approvedAt,
    approvedBy: stamp.approvedBy,
    reason: stamp.reason,
    executionFingerprint: getWorkflowExecutionFingerprint(serializedDefinition, identity),
  };
  return JSON.stringify(definition);
}

/** Check the saved approval against current executable configuration. */
export function isWorkflowApprovalCurrent(
  serializedDefinition: string,
  identity: WorkflowExecutionIdentity,
): boolean {
  const definition = parseWorkflowDefinition(serializedDefinition);
  if (!definition) return false;

  const approvalGate = definition.approvalGate;
  if (approvalGate === null || typeof approvalGate !== "object" || Array.isArray(approvalGate)) return false;
  const executionFingerprint = (approvalGate as Record<string, unknown>).executionFingerprint;
  return (approvalGate as Record<string, unknown>).approved === true &&
    typeof executionFingerprint === "string" &&
    executionFingerprint === getWorkflowExecutionFingerprint(serializedDefinition, identity);
}

/** Remove approval after a workflow edit; malformed definitions remain unapproved. */
export function revokeWorkflowApproval(serializedDefinition: string): string {
  const definition = parseWorkflowDefinition(serializedDefinition);
  if (!definition) return serializedDefinition;
  delete definition.approvalGate;
  return JSON.stringify(definition);
}

export function createWorkflowRunRevisionMetadata(
  serializedDefinition: string,
  identity: WorkflowExecutionIdentity,
): string {
  return JSON.stringify({ workflowExecutionFingerprint: getWorkflowExecutionFingerprint(serializedDefinition, identity) });
}

export function readWorkflowRunRevisionFingerprint(metadata: string | null): string | null {
  if (!metadata) return null;
  try {
    const parsed: unknown = JSON.parse(metadata);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const fingerprint = (parsed as Record<string, unknown>).workflowExecutionFingerprint;
    return typeof fingerprint === "string" && /^[a-f0-9]{64}$/.test(fingerprint) ? fingerprint : null;
  } catch {
    return null;
  }
}

export function formatWorkflowApprovalActor(method: "api_key" | "oauth" | "session", userId: string): string {
  return `mcp:${method}:${userId}`;
}
