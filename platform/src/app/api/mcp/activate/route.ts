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
} from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { getSkillActivationNameAliases, resolveSkillActivation } from "@/lib/skill-activation-eligibility";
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

    // ── 3. Resolve publication eligibility and the verified source artifact ─
    const resolution = await resolveSkillActivation(skillName, {
      findDatabaseRecords: (skillNameAliases) => prisma.skill.findMany({
        where: { skillName: { in: skillNameAliases, mode: "insensitive" } },
        select: { skillName: true, featureFlag: true, status: true, accessLevel: true },
      }),
      loadVerifiedArtifact: loadVerifiedSkillArtifact,
    });
    if (!resolution.allowed) {
      if (resolution.reason === "invalid_skill_name") {
        return errorResponse("INVALID_INPUT", "A valid skillName is required for activation", 400);
      }
      if (resolution.reason === "not_publishable" || resolution.reason === "skill_not_found") {
        return errorResponse("SKILL_NOT_FOUND", "Skill not found in the published registry", 404);
      }
      if (resolution.reason === "database_unavailable") {
        console.error("[MCP /activate] skill eligibility failed", { requestId, component: "skill-catalog", check: "database-lookup" });
        return errorResponse("SKILL_CATALOG_UNAVAILABLE", "Skill publication status could not be verified. No activation was performed.", 503);
      }
      if (resolution.reason === "artifact_unavailable") {
        console.error("[MCP /activate] skill eligibility failed", { requestId, component: "skill-artifact", check: "verified-artifact-load" });
        return errorResponse("SKILL_ARTIFACT_UNAVAILABLE", "The canonical skill artifact could not be loaded or verified. No activation was performed.", 503);
      }
      console.error("[MCP /activate] skill eligibility failed", { requestId, component: "skill-catalog", check: resolution.reason });
      return errorResponse("SKILL_PUBLICATION_INVALID", "Skill publication metadata could not be verified. No activation was performed.", 503);
    }
    const { artifact, skillName: effectiveSkillName, accessLevel: skillAccessLevel } = resolution;

    // ── 4. Validate API key scope (if the key has a scope defined) ────────
    if (apiKeyScope !== null) {
      if (!canActivateMcpSkill("api_key", apiKeyScope)) {
        return errorResponse("FORBIDDEN", "This API key does not have MCP read permission for skill activation", 403);
      }
      const allowedSkills = getMcpSkillAllowlist("api_key", apiKeyScope);
      if (
        allowedSkills &&
        !getSkillActivationNameAliases(effectiveSkillName).some((alias) => allowedSkills.includes(alias))
      ) {
        return errorResponse("FORBIDDEN", "This skill is outside your API key's permitted scope", 403);
      }
    }

    // ── 5. Atomically enforce and consume entitlement ──────────────────────
    let entitlement;
    try {
      entitlement = await consumeEntitlement({
        userId,
        plan: callerPlan,
        orgId: callerOrgId,
        skillAccessLevel,
        skillName: effectiveSkillName,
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
