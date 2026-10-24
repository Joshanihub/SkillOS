import "server-only";

import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { resolveMcpApplicationOrigin } from "./mcp-endpoint";

export const WORKFLOW_MCP_TOKEN_TTL_SECONDS = 120;
export const WORKFLOW_MCP_SCOPE = "mcp:workflow";
const WORKFLOW_MCP_TOKEN_USE = "workflow_execution";
const MINIMUM_SIGNING_KEY_BYTES = 32;

export interface WorkflowMcpAuthorizationContext {
  runId: string;
  workflowId: string;
  userId: string;
  /** Null means a personal workflow; a value is an organization tenancy boundary. */
  orgId?: string | null;
  allowedSkillNames: string[];
}

export interface WorkflowMcpClaims extends Omit<WorkflowMcpAuthorizationContext, "orgId"> {
  orgId: string | null;
  scope: typeof WORKFLOW_MCP_SCOPE;
  issuedAt: number;
  expiresAt: number;
}

export interface WorkflowMcpRunRecord {
  status: string;
  workflow: {
    id: string;
    userId: string;
    orgId: string | null;
    status: string;
  };
}

function normalizeSkillName(skillName: string): string {
  return skillName.trim().replace(/-/g, "_").toLowerCase();
}

function getSigningKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
  const key = new TextEncoder().encode(secret);

  if (key.byteLength < MINIMUM_SIGNING_KEY_BYTES) {
    throw new Error("AUTH_SECRET or NEXTAUTH_SECRET must contain at least 32 bytes for workflow MCP authorization.");
  }

  return key;
}

export function isWorkflowMcpSigningKeyConfigured(): boolean {
  try {
    getSigningKey();
    return true;
  } catch {
    return false;
  }
}

function getIssuer(): string {
  const issuer = resolveMcpApplicationOrigin()?.origin;
  if (!issuer) throw new Error("NEXT_PUBLIC_URL must be a valid secure application origin for workflow MCP authorization.");
  return issuer;
}

function getAudience(): string {
  return `${getIssuer()}/api/mcp`;
}

export async function createWorkflowMcpToken(context: WorkflowMcpAuthorizationContext): Promise<string> {
  const orgId = context.orgId ?? null;
  if ([context.runId, context.workflowId, context.userId].some((value) => value.length === 0 || value.length > 128) ||
    (orgId !== null && (orgId.length === 0 || orgId.length > 128))) {
    throw new Error("Workflow MCP authorization requires valid workflow, run, and user identifiers.");
  }

  const allowedSkillNames = [...new Set(context.allowedSkillNames.map(normalizeSkillName))].filter(Boolean);
  if (allowedSkillNames.length === 0 || allowedSkillNames.some((skillName) => skillName.length > 128)) {
    throw new Error("Workflow MCP authorization requires a non-empty list of unique skill names.");
  }

  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({
    token_use: WORKFLOW_MCP_TOKEN_USE,
    scope: WORKFLOW_MCP_SCOPE,
    workflow_id: context.workflowId,
    workflow_run_id: context.runId,
    organization_id: orgId,
    allowed_skill_names: allowedSkillNames,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(getIssuer())
    .setAudience(getAudience())
    .setSubject(context.userId)
    .setIssuedAt(now)
    .setExpirationTime(now + WORKFLOW_MCP_TOKEN_TTL_SECONDS)
    .setJti(randomUUID())
    .sign(getSigningKey());
}

export async function verifyWorkflowMcpToken(token: string): Promise<WorkflowMcpClaims | null> {
  try {
    const { payload, protectedHeader } = await jwtVerify(token, getSigningKey(), {
      issuer: getIssuer(),
      audience: getAudience(),
      algorithms: ["HS256"],
      clockTolerance: 5,
    });

    const now = Math.floor(Date.now() / 1000);
    const issuedAt = payload.iat;
    const expiresAt = payload.exp;
    const runId = payload.workflow_run_id;
    const workflowId = payload.workflow_id;
    const userId = payload.sub;
    const orgId = payload.organization_id;
    const allowedSkillNames = payload.allowed_skill_names;
    const validSkillNames = Array.isArray(allowedSkillNames) &&
      allowedSkillNames.length > 0 &&
      allowedSkillNames.every((skillName) => typeof skillName === "string" && skillName.length > 0 && skillName.length <= 128);

    if (
      protectedHeader.typ !== "JWT" ||
      payload.token_use !== WORKFLOW_MCP_TOKEN_USE ||
      payload.scope !== WORKFLOW_MCP_SCOPE ||
      typeof issuedAt !== "number" ||
      typeof expiresAt !== "number" ||
      issuedAt > now + 5 ||
      expiresAt <= now ||
      expiresAt - issuedAt > WORKFLOW_MCP_TOKEN_TTL_SECONDS ||
      typeof runId !== "string" || runId.length === 0 || runId.length > 128 ||
      typeof workflowId !== "string" || workflowId.length === 0 || workflowId.length > 128 ||
      typeof userId !== "string" || userId.length === 0 || userId.length > 128 ||
      (orgId !== null && (typeof orgId !== "string" || orgId.length === 0 || orgId.length > 128)) ||
      !validSkillNames
    ) {
      return null;
    }

    return {
      runId,
      workflowId,
      userId,
      orgId: orgId as string | null,
      allowedSkillNames: allowedSkillNames as string[],
      scope: WORKFLOW_MCP_SCOPE,
      issuedAt,
      expiresAt,
    };
  } catch {
    return null;
  }
}

export function matchesActiveWorkflowMcpRun(
  claims: WorkflowMcpClaims,
  run: WorkflowMcpRunRecord | null
): boolean {
  return Boolean(
    run &&
    run.status === "running" &&
    run.workflow.id === claims.workflowId &&
    run.workflow.userId === claims.userId &&
    run.workflow.orgId === claims.orgId &&
    run.workflow.status === "ready"
  );
}

export function isWorkflowMcpToolAllowed(toolName: string): boolean {
  return toolName === "activate_skill";
}

export function isWorkflowMcpSkillAllowed(
  claims: Pick<WorkflowMcpClaims, "allowedSkillNames">,
  skillName: unknown
): boolean {
  if (typeof skillName !== "string") return false;
  const requestedSkillName = normalizeSkillName(skillName);
  return claims.allowedSkillNames.some((allowedSkillName) => normalizeSkillName(allowedSkillName) === requestedSkillName);
}
