import { isPlan, type Plan } from "./plan-registry";

export interface ApiKeyCacheResult {
  valid: boolean;
  userId?: string;
  role?: string;
  founderAccess?: boolean;
  plan?: Plan;
  orgId?: string | null;
  scope?: string;
  keyId?: string;
  expiresAt?: string | null;
}

export function getApiKeyCacheKey(keyHash: string): string {
  return `auth:apikey:${keyHash}`;
}

/** Parse only cache records that satisfy the shape required by the auth fast path. */
export function parseApiKeyCacheResult(serialized: string): ApiKeyCacheResult | null {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.valid !== "boolean") return null;
  if (!candidate.valid) return { valid: false };

  if (
    typeof candidate.userId !== "string" || candidate.userId.length === 0 ||
    typeof candidate.role !== "string" || candidate.role.length === 0 ||
    typeof candidate.plan !== "string" || !isPlan(candidate.plan) ||
    typeof candidate.scope !== "string" || candidate.scope.length === 0 ||
    typeof candidate.keyId !== "string" || candidate.keyId.length === 0 ||
    (candidate.orgId !== null && typeof candidate.orgId !== "string") ||
    (candidate.founderAccess !== undefined && typeof candidate.founderAccess !== "boolean") ||
    (candidate.expiresAt !== undefined && candidate.expiresAt !== null &&
      (typeof candidate.expiresAt !== "string" || !Number.isFinite(Date.parse(candidate.expiresAt))))
  ) return null;

  return {
    valid: true,
    userId: candidate.userId,
    role: candidate.role,
    founderAccess: candidate.founderAccess as boolean | undefined,
    plan: candidate.plan,
    orgId: candidate.orgId as string | null,
    scope: candidate.scope,
    keyId: candidate.keyId,
    expiresAt: candidate.expiresAt as string | null | undefined,
  };
}
