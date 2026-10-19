/**
 * POST /api/entitlements/check
 *
 * Called by the MCP Runtime's entitlement gate.
 * Accepts: Authorization: Bearer <api_key>  OR  session cookie.
 * Returns: { allowed, reason?, remaining?, resetAt?, warningMessage?, upgradeUrl? }
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { validateApiKey, checkEntitlement, recordUsage, type Plan, type SkillAccessLevel } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const RequestSchema = z.object({
  skillName:   z.string(),
  accessLevel: z.enum(["ordinary", "premium", "enterprise_only"]),
  record:      z.boolean().optional().default(true), // set false for dry-run checks
});

export async function POST(req: NextRequest) {
  let requestedAccessLevel: SkillAccessLevel | null = null;
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request", details: parsed.error.flatten() }, { status: 400 });
    }
    const { skillName, accessLevel, record } = parsed.data;
    requestedAccessLevel = accessLevel;

    let userId: string | null = null;
    let plan: Plan = "free";
    let orgId: string | null = null;
    let founderAccess = false;

    // 1. Try API key (from Authorization header — MCP runtime calls)
    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      if (keyResult.valid && keyResult.userId) {
        userId = keyResult.userId;
        plan = keyResult.plan ?? "free";
        orgId = keyResult.orgId ?? null;
        founderAccess = keyResult.founderAccess === true;
      } else {
        // Invalid API key → treat as free anonymous (don't hard-reject — fail open)
        userId = null;
        plan = "free";
      }
    }

    let userRole: string | undefined = undefined;

    // 2. Try session (web calls)
    if (!userId) {
      const session = await auth();
      if (session?.user?.id) {
        userId = session.user.id;
        userRole = session.user.role;
        founderAccess = session.user.founderAccess === true;
        plan = session.user.plan ?? "free";
        orgId = session.user.orgId ?? null;
      }
    }

    // 3. Anonymous — free tier only
    if (!userId) {
      if (accessLevel !== "ordinary") {
        return NextResponse.json({
          allowed: false,
          reason: "plan_insufficient",
          upgradeUrl: "/pricing?highlight=pro",
        });
      }
      return NextResponse.json({ allowed: true, remaining: null });
    }

    const ctx = {
      userId,
      plan,
      orgId,
      skillAccessLevel: accessLevel as SkillAccessLevel,
      skillName,
      role: userRole,
      founderAccess,
    };
    const result = await checkEntitlement(ctx);

    // Record usage only if allowed and not a dry-run
    if (result.allowed && record) {
      await recordUsage(ctx).catch(() => null); // Non-blocking
    }

    return NextResponse.json({
      allowed: result.allowed,
      reason: result.reason,
      remaining: result.remaining,
      dailyQuota: result.dailyQuota,
      resetAt: result.resetAt?.toISOString(),
      warningMessage: result.warningMessage,
      upgradeUrl: result.upgradeUrl,
    });
  } catch (err) {
    console.error("[entitlements/check]", err);
    // A service failure must never unlock premium or enterprise functionality.
    // Ordinary skills stay available in the open-core product.
    if (requestedAccessLevel === "ordinary") {
      return NextResponse.json({ allowed: true, remaining: null, warningMessage: "Usage tracking is temporarily unavailable." });
    }
    return NextResponse.json({
      allowed: false,
      reason: "entitlement_unavailable",
      upgradeUrl: "/pricing?highlight=pro",
    }, { status: 503 });
  }
}
