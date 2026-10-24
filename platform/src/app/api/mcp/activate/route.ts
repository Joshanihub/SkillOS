/**
 * POST /api/mcp/activate
 *
 * Activates a SkillOS Labs Inc skill and returns its governance system prompt.
 * Used by MCP-connected clients (Claude Desktop, Cursor, etc.).
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Returns: SkillActivationResponse
 *
 * Entitlement gate (runs before activation):
 *   1. Resolve caller identity (API key or session)
 *   2. Look up skill accessLevel + user plan from the database
 *   3. Validate API key scope (if the key has one)
 *   4. Atomically consume entitlement — 403/503 if denied or unavailable
 *   5. Activate
 *   6. Record activation telemetry after a successful reservation
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  validateApiKey,
  consumeEntitlement,
  EntitlementQuotaUnavailableError,
  type Plan,
  type SkillAccessLevel,
} from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { canActivateMcpSkill, getMcpSkillAllowlist } from "@/lib/mcp-skill-scope";
import { z } from "zod";

const RequestSchema = z.object({
  skillName: z.string().min(1),
  version: z.string().optional(),
  temperatureMode: z.enum(["conservative", "balanced", "creative"]).optional(),
  accessLevel: z.enum(["ordinary", "premium", "enterprise_only"]).optional(),
});

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id")?.trim() || crypto.randomUUID();
  const errorResponse = (code: string, error: string, status: number, details?: Record<string, unknown>) =>
    NextResponse.json(
      { error, code, requestId, retryable: status >= 500, ...(details ?? {}) },
      { status, headers: { "x-request-id": requestId } },
    );

  try {
    // ── 1. Resolve caller identity ────────────────────────────────────────
    let userId: string | null = null;
    let callerPlan: Plan = "free";
    let callerOrgId: string | null = null;
    let apiKeyScope: string | null = null;
    let founderAccess = false;
    const region = "global";

    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      if (keyResult.valid && keyResult.userId) {
        userId = keyResult.userId;
        callerPlan = keyResult.plan ?? "free";
        callerOrgId = keyResult.orgId ?? null;
        apiKeyScope = keyResult.scope ?? "full";
        founderAccess = keyResult.founderAccess === true;
      } else {
        return errorResponse("AUTH_REQUIRED", "Invalid API key", 401);
      }
    }

    if (!userId) {
      const session = await auth();
      if (session?.user?.id) {
        userId = session.user.id;

        founderAccess = session.user.founderAccess === true;
        // Session plan already reflects the canonical purchased/override/founder selection resolver.
        const membership = await prisma.orgMembership.findFirst({
          where: { userId: session.user.id, joinedAt: { not: null } },
          select: { orgId: true },
        });
        callerPlan = session.user.plan ?? "free";
        callerOrgId = membership?.orgId ?? null;
      }
    }

    if (!userId) {
      return errorResponse("AUTH_REQUIRED", "Authentication required", 401);
    }

    // ── 2. Validate request body ──────────────────────────────────────────
    const body = await req.json().catch(() => null);
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse("INVALID_INPUT", "Invalid activation request", 400, { details: parsed.error.flatten() });
    }

    const { skillName } = parsed.data;
    const normalized = skillName.replace(/-/g, "_");
    const hyphenated = skillName.replace(/_/g, "-");

    // ── 3. Look up the skill's access level from the database ─────────────
    const skillRecord = await prisma.skill.findFirst({
      where: {
        OR: [
          { skillName },
          { skillName: normalized },
          { skillName: hyphenated },
        ],
      },
      select: { skillName: true, accessLevel: true },
    });

    let effectiveSkillName = skillRecord?.skillName ?? skillName;
    let skillAccessLevel: SkillAccessLevel = (skillRecord?.accessLevel as SkillAccessLevel) ?? "ordinary";

    if (!skillRecord) {
      const artifact = await loadVerifiedSkillArtifact(skillName);
      if (artifact) {
        effectiveSkillName = artifact.skill.skillName;
        skillAccessLevel = artifact.skill.accessLevel as SkillAccessLevel;
      } else {
        return errorResponse("SKILL_NOT_FOUND", "Skill not found in registry", 404);
      }
    }

    // ── 4. Validate API key scope (if the key has a scope defined) ────────
    if (apiKeyScope !== null) {
      if (!canActivateMcpSkill("api_key", apiKeyScope)) {
        return errorResponse("FORBIDDEN", "This API key does not have MCP read permission for skill activation", 403);
      }
      const allowedSkills = getMcpSkillAllowlist("api_key", apiKeyScope);
      if (
        allowedSkills &&
        !allowedSkills.includes(effectiveSkillName) &&
        !allowedSkills.includes(normalized) &&
        !allowedSkills.includes(hyphenated)
      ) {
        return errorResponse("FORBIDDEN", "This skill is outside your API key's permitted scope", 403);
      }
    }

    // Load and verify the immutable artifact before consuming quota, so a broken
    // registry artifact does not charge an activation that never happened.
    const artifact = await loadVerifiedSkillArtifact(skillName);
    if (!artifact) return errorResponse("SKILL_ARTIFACT_UNAVAILABLE", "The canonical skill artifact could not be loaded or verified. No activation was performed.", 503);

    // ── 5. Atomically enforce and consume entitlement ──────────────────────
    let entitlement;
    try {
      entitlement = await consumeEntitlement({
        userId,
        plan: callerPlan,
        orgId: callerOrgId,
        skillAccessLevel,
        skillName,
        founderAccess,
      });
    } catch (error) {
      if (error instanceof EntitlementQuotaUnavailableError) {
        return errorResponse("ENTITLEMENT_UNAVAILABLE", "Usage limits could not be verified. No activation was performed; retry shortly.", 503);
      }
      throw error;
    }

    if (!entitlement.allowed) {
      const isPlanInsufficient = entitlement.reason === "plan_insufficient";
      return errorResponse(
        "FORBIDDEN",
        isPlanInsufficient
          ? "Your current plan does not include access to this skill"
          : "Daily skill activation limit reached",
        403,
        { reason: entitlement.reason, upgradeUrl: entitlement.upgradeUrl, resetAt: entitlement.resetAt },
      );
    }

    // ── 6. Return the immutable registry artifact ──────────────────────────
    // Database rows govern access, but never replace the versioned artifact
    // returned to an MCP client.
    const registrySkill = artifact.skill;
    const response = {
      skillName: registrySkill.skillName,
      version: registrySkill.version,
      systemPrompt: registrySkill.content,
      artifactSha256: artifact.sha256,
      allowed: true,
      region,
    };

    // Surface quota warning in response headers so clients can surface it
    if (entitlement.reason === "quota_warning" && entitlement.warningMessage) {
      const res = NextResponse.json({ ...response, requestId });
      res.headers.set("x-request-id", requestId);
      res.headers.set("X-SkillOS-Quota-Warning", entitlement.warningMessage);
      return res;
    }

    const res = NextResponse.json({ ...response, requestId });
    res.headers.set("x-request-id", requestId);
    return res;
  } catch (error: unknown) {
    console.error("[MCP /activate]", { errorType: error instanceof Error ? error.name : "unknown" });
    return errorResponse("INTERNAL_ERROR", "Skill activation could not be completed.", 500);
  }
}
