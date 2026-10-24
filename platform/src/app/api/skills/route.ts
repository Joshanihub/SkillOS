/**
 * GET /api/skills
 *
 * Public read-only endpoint — returns feature-flagged skills.
 * Used by the MCP runtime to hydrate its in-memory registry cache
 * instead of reading .md files directly from disk.
 *
 * Auth: Bearer <api_key>  OR  session cookie.
 * Anonymous callers receive only ordinary-access skill metadata (no content).
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { describeEffectiveEntitlements, validateApiKey, type Plan, type SkillAccessLevel } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";
import { skillCache, cacheKeys, withCache } from "@/lib/cache";
import { getOptimizedSkillList } from "@/lib/db-optimizer";
import { withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { createErrorResponse, createSuccessResponse, classifyError, logServerError } from "@/lib/api-response";
import { getMcpSkillAllowlist } from "@/lib/mcp-skill-scope";

export async function GET(req: NextRequest) {
  try {
    // ── 1. Resolve caller identity ────────────────────────────────────────
    let authenticated = false;
    let callerPlan: Plan = "free";
    let founderAccess = false;
    let allowedSkillsList: string[] | null = null;

    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      authenticated = keyResult.valid;
      if (authenticated) {
        callerPlan = keyResult.plan ?? "free";
        founderAccess = keyResult.founderAccess === true;
        allowedSkillsList = getMcpSkillAllowlist("api_key", keyResult.scope ?? "full");
      }
    }

    if (!authenticated) {
      const session = await auth();
      const sessionUserId = session?.user?.id ?? null;
      authenticated = !!sessionUserId;
      if (sessionUserId) {
        founderAccess = session?.user?.founderAccess === true;
        const sub = await withCircuitBreaker(() =>
          prisma.subscription.findUnique({
            where: { userId: sessionUserId },
            select: {
              id: true, plan: true, status: true, paymentProvider: true,
              paymentSubscriptionId: true, currentPeriodEnd: true,
            },
          })
        );
        await expireOneOffPaystackPeriodIfNeeded(sub);
        callerPlan = founderAccess
          ? session?.user?.plan ?? "free"
          : effectivePlanAfterOneOffPaystackExpiry(sub) as Plan;
        allowedSkillsList = null; // Web sessions use the session authorization path.
      }
    }

    // Determine allowed access levels based on plan
    const allowedAccessLevels = describeEffectiveEntitlements(callerPlan, founderAccess).accessLevels;

    // ── 2. Handle specific skill lookup vs list ───────────────────────────
    const url = new URL(req.url);
    const specificSkillName = url.searchParams.get("skillName");

    if (specificSkillName) {
      const normalized = specificSkillName.replace(/-/g, "_");
      const hyphenated = specificSkillName.replace(/_/g, "-");

      const skill = await withCircuitBreaker(() =>
        prisma.skill.findFirst({
          where: {
            featureFlag: true,
            status: { not: "deprecated" },
            OR: [
              { skillName: specificSkillName },
              { skillName: normalized },
              { skillName: hyphenated },
            ],
          },
          select: {
            skillName: true,
            displayName: true,
            version: true,
            status: true,
            domain: true,
            subdomain: true,
            tier: true,
            accessLevel: true,
            license: true,
            filePath: true,
            ...(authenticated ? { content: true, verticalTags: true } : {}),
          },
        })
      );

      if (!skill) {
        return createErrorResponse("NOT_FOUND");
      }

      // Check plan vs skill access level
      if (!allowedAccessLevels.includes(skill.accessLevel as SkillAccessLevel)) {
        return createErrorResponse("FORBIDDEN", {
          message: "Insufficient plan to access this skill",
        });
      }

      // Check API key scope
      if (allowedSkillsList !== null) {
        if (
          !allowedSkillsList.includes(skill.skillName) &&
          !allowedSkillsList.includes(normalized) &&
          !allowedSkillsList.includes(hyphenated)
        ) {
          return createErrorResponse("FORBIDDEN", {
            message: "Skill outside API key scope",
          });
        }
      }

      return NextResponse.json(skill);
    }

    // ── 3. Handle list endpoint ───────────────────────────────────────────
    const query = url.searchParams.get("q")?.trim() || "";
    const filterDomain = url.searchParams.get("domain")?.trim() || "";
    const rawTier = url.searchParams.get("tier");
    const filterTier = rawTier !== null && rawTier !== "" && !isNaN(Number(rawTier)) ? Number(rawTier) : undefined;
    const reqAccessLevel = url.searchParams.get("accessLevel")?.trim();

    // If requested accessLevel is provided, intersect with allowedAccessLevels
    const effectiveAccessLevels = reqAccessLevel && allowedAccessLevels.includes(reqAccessLevel as SkillAccessLevel)
      ? [reqAccessLevel]
      : allowedAccessLevels;

    const skills = await withCircuitBreaker(() =>
      prisma.skill.findMany({
        where: {
          featureFlag: true,
          status: { not: "deprecated" },
          accessLevel: { in: effectiveAccessLevels },
          ...(allowedSkillsList ? { skillName: { in: allowedSkillsList } } : {}),
          ...(filterDomain ? { domain: { contains: filterDomain, mode: "insensitive" as const } } : {}),
          ...(filterTier !== undefined ? { tier: filterTier } : {}),
          ...(query ? {
            OR: [
              { skillName: { contains: query, mode: "insensitive" as const } },
              { displayName: { contains: query, mode: "insensitive" as const } },
              { domain: { contains: query, mode: "insensitive" as const } },
            ],
          } : {}),
        },
        select: {
          skillName: true,
          displayName: true,
          version: true,
          status: true,
          domain: true,
          subdomain: true,
          tier: true,
          accessLevel: true,
          license: true,
          filePath: true,
          ...(authenticated ? { content: true, verticalTags: true } : {}),
        },
        orderBy: [{ tier: "asc" }, { skillName: "asc" }],
      })
    );

    return NextResponse.json(skills);
  } catch (error: unknown) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/skills",
      requestId: classified.requestId,
      method: "GET",
    });
    return createErrorResponse(classified.code, {
      requestId: classified.requestId,
    });
  }
}
