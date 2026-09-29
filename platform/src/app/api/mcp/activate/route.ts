/**
 * POST /api/mcp/activate
 *
 * Activates a SkillOS skill and returns its governance system prompt.
 * Used by MCP-connected clients (Claude Desktop, Cursor, etc.).
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Returns: SkillActivationResponse
 *
 * Entitlement gate (runs before activation):
 *   1. Resolve caller identity (API key or session)
 *   2. Look up skill accessLevel + user plan from the database
 *   3. Validate API key scope (if the key has one)
 *   4. checkEntitlement — 403 if denied
 *   5. Activate
 *   6. recordUsage
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  validateApiKey,
  checkEntitlement,
  recordUsage,
  type Plan,
  type SkillAccessLevel,
} from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { getSkill } from "@/lib/skill-reader";
import { z } from "zod";

const RequestSchema = z.object({
  skillName:       z.string().min(1),
  version:         z.string().optional(),
  temperatureMode: z.enum(["conservative", "balanced", "creative"]).optional(),
  accessLevel:     z.enum(["ordinary", "premium", "enterprise_only"]).optional(),
});

export async function POST(req: NextRequest) {
  try {
    // ── 1. Resolve caller identity ────────────────────────────────────────
    let userId: string | null = null;
    let callerPlan: Plan = "free";
    let callerOrgId: string | null = null;
    let apiKeyScope: string | null = null;
    const region = "global";

    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      if (keyResult.valid && keyResult.userId) {
        userId      = keyResult.userId;
        callerPlan  = keyResult.plan ?? "free";
        callerOrgId = keyResult.orgId ?? null;
        apiKeyScope = keyResult.scope ?? null;
      } else {
        return NextResponse.json(
          { error: "Invalid API key", code: "AUTH_REQUIRED" },
          { status: 401 },
        );
      }
    }

    if (!userId) {
      const session = await auth();
      if (session?.user?.id) {
        userId = session.user.id;

        // Resolve plan + orgId — plan lives on Subscription, orgId on OrgMembership
        const [sub, membership] = await Promise.all([
          prisma.subscription.findUnique({
            where: { userId: session.user.id },
            select: { plan: true },
          }),
          prisma.orgMembership.findFirst({
            where: { userId: session.user.id, joinedAt: { not: null } },
            select: { orgId: true },
          }),
        ]);
        callerPlan  = (sub?.plan ?? "free") as Plan;
        callerOrgId = membership?.orgId ?? null;
      }
    }

    if (!userId) {
      return NextResponse.json(
        { error: "Authentication required", code: "AUTH_REQUIRED" },
        { status: 401 },
      );
    }

    // ── 2. Validate request body ──────────────────────────────────────────
    const body = await req.json().catch(() => null);
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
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

    if (!skillRecord) {
      return NextResponse.json(
        {
          error: "Skill entitlement metadata is unavailable. No activation was performed.",
          code: "SKILL_POLICY_UNAVAILABLE",
        },
        { status: 503 },
      );
    }

    const skillAccessLevel: SkillAccessLevel =
      skillRecord.accessLevel as SkillAccessLevel;

    // ── 4. Validate API key scope (if the key has a scope defined) ────────
    if (apiKeyScope !== null) {
      // scope is stored as a comma-separated list of allowed skill names
      const allowedSkills = apiKeyScope.split(",").map((s) => s.trim());
      const effectiveName = skillRecord.skillName;
      if (
        !allowedSkills.includes(effectiveName) &&
        !allowedSkills.includes(normalized) &&
        !allowedSkills.includes(hyphenated)
      ) {
        return NextResponse.json(
          {
            error: "This skill is outside your API key's permitted scope",
            code: "FORBIDDEN",
          },
          { status: 403 },
        );
      }
    }

    // ── 5. Entitlement check ──────────────────────────────────────────────
    const entitlement = await checkEntitlement({
      userId,
      plan: callerPlan,
      orgId: callerOrgId,
      skillAccessLevel,
      skillName,
    });

    if (!entitlement.allowed) {
      const isPlanInsufficient = entitlement.reason === "plan_insufficient";
      return NextResponse.json(
        {
          error: isPlanInsufficient
            ? "Your current plan does not include access to this skill"
            : "Daily skill activation limit reached",
          code: "FORBIDDEN",
          reason: entitlement.reason,
          upgradeUrl: entitlement.upgradeUrl,
          resetAt: entitlement.resetAt,
        },
        { status: 403 },
      );
    }

    // ── 6. Activate the immutable registry artifact ───────────────────────
    // Database rows govern access, but never replace the versioned artifact
    // returned to an MCP client.
    const registrySkill = await getSkill(skillName);
    if (!registrySkill) {
      return NextResponse.json(
        { error: `Skill '${skillName}' not found in the registry artifact set`, code: "SKILL_NOT_FOUND" },
        { status: 404 },
      );
    }
    if (registrySkill.content.trim().length < 100) {
      return NextResponse.json(
        { error: `Skill '${skillName}' has no loadable registry artifact`, code: "SKILL_ARTIFACT_UNLOADABLE" },
        { status: 503 },
      );
    }
    const response = {
      skillName: registrySkill.skillName,
      version: registrySkill.version,
      systemPrompt: registrySkill.content,
      allowed: true,
      region,
    };

    // ── 7. Record usage (non-blocking — a failure must not break the response) ──
    recordUsage({
      userId,
      plan: callerPlan,
      orgId: callerOrgId,
      skillAccessLevel,
      skillName,
    }).catch((err) => {
      console.error("[MCP /activate] recordUsage failed (non-fatal):", err);
    });

    // Surface quota warning in response headers so clients can surface it
    if (entitlement.reason === "quota_warning" && entitlement.warningMessage) {
      const res = NextResponse.json(response);
      res.headers.set("X-SkillOS-Quota-Warning", entitlement.warningMessage);
      return res;
    }

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    console.error("[MCP /activate]", error);
    return NextResponse.json(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
