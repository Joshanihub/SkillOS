/**
 * SkillOS Platform — Entitlement Service
 *
 * Single source of truth for "can this user/org do this right now?"
 * Used by:
 *   - Next.js middleware (web routes)
 *   - API route handlers (REST calls)
 *   - MCP Runtime gate (via API key validation)
 *
 * Design principles:
 *   - Never hard-error without context: always return WHY and WHEN it resets
 *   - Soft warnings at 80% quota
 *   - Team plans check org-pooled quota, not individual quota
 *   - Enterprise plans are never rate-limited (-1 = unlimited)
 */

import { prisma } from "@/lib/prisma";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SkillAccessLevel = "ordinary" | "premium" | "enterprise_only";
export type Plan = "free" | "pro" | "team" | "enterprise";

export interface EntitlementResult {
  allowed: boolean;
  reason?: "plan_insufficient" | "rate_limit_exceeded" | "quota_warning";
  remaining?: number;
  dailyQuota?: number;
  resetAt?: Date;
  upgradeUrl?: string;
  warningMessage?: string;
}

interface QuotaCheckContext {
  userId: string;
  plan: Plan;
  orgId: string | null;
  skillAccessLevel: SkillAccessLevel;
  skillName?: string;
  role?: string;
}

// ─── Plan Access Matrix ───────────────────────────────────────────────────────

const PLAN_ACCESS: Record<Plan, Set<SkillAccessLevel>> = {
  free:       new Set(["ordinary"]),
  pro:        new Set(["ordinary", "premium"]),
  team:       new Set(["ordinary", "premium"]),
  enterprise: new Set(["ordinary", "premium", "enterprise_only"]),
};

// ─── Default Policies (fallback if DB policies not found) ────────────────────

const DEFAULT_QUOTAS: Record<Plan, Record<"ordinary" | "premium", number>> = {
  free:       { ordinary: 10,  premium: 0   },
  pro:        { ordinary: 200, premium: 20  },
  team:       { ordinary: 500, premium: 100 },
  enterprise: { ordinary: -1,  premium: -1  },
};

// ─── Core Check ───────────────────────────────────────────────────────────────

export async function checkEntitlement(
  ctx: QuotaCheckContext
): Promise<EntitlementResult> {
  const { userId, plan, orgId, skillAccessLevel, skillName, role } = ctx;

  // 0. Admin role gets an automatic free pass on all skills, models, and quotas
  if (role === "admin" || plan === "enterprise") {
    return { allowed: true, remaining: -1 };
  }

  // 1. Enterprise_only skill — only enterprise plan (already bypassed above if enterprise/admin)
  if (skillAccessLevel === "enterprise_only") {
    return {
      allowed: false,
      reason: "plan_insufficient",
      upgradeUrl: "/pricing?highlight=enterprise",
    };
  }

  // 2. Premium skill — needs pro, team, or enterprise
  if (
    skillAccessLevel === "premium" &&
    !PLAN_ACCESS[plan].has("premium")
  ) {
    return {
      allowed: false,
      reason: "plan_insufficient",
      upgradeUrl: "/pricing?highlight=pro",
    };
  }

  // 3. Quota check

  // 4. Quota check
  const today = todayUTC();
  const poolKey = plan === "team" && orgId ? orgId : null;
  const lookupKey = poolKey
    ? { orgId: poolKey, date: today, skillAccessLevel }
    : { userId, orgId: null, date: today, skillAccessLevel };

  // Get policy from DB (falls back to hardcoded defaults)
  const policy = await prisma.rateLimitPolicy.findUnique({
    where: { plan_skillAccessLevel: { plan, skillAccessLevel } },
  }).catch(() => null);

  const dailyQuota =
    policy?.dailyQuota ??
    DEFAULT_QUOTAS[plan]?.[skillAccessLevel] ??
    10;

  // Unlimited
  if (dailyQuota === -1) return { allowed: true, remaining: -1 };

  // Get current usage
  const usageWhere = poolKey
    ? { orgId: poolKey, userId: null, date: today, skillAccessLevel }
    : { userId, orgId: null, date: today, skillAccessLevel };

  const usage = await prisma.rateLimitUsage.findFirst({ where: usageWhere });
  const currentCount = usage?.count ?? 0;

  const remaining = dailyQuota - currentCount;
  const resetAt = tomorrowMidnightUTC();

  if (remaining <= 0) {
    return {
      allowed: false,
      reason: "rate_limit_exceeded",
      remaining: 0,
      dailyQuota,
      resetAt,
      upgradeUrl: "/pricing?highlight=pro",
    };
  }

  // Soft warning at 80%
  const warningThreshold = Math.floor(dailyQuota * 0.8);
  if (currentCount >= warningThreshold) {
    return {
      allowed: true,
      reason: "quota_warning",
      remaining,
      dailyQuota,
      resetAt,
      warningMessage: `You've used ${currentCount} of ${dailyQuota} daily skill activations. Resets ${formatResetTime(resetAt)}.`,
    };
  }

  return { allowed: true, remaining, dailyQuota };
}

// ─── Record Usage ─────────────────────────────────────────────────────────────

export async function recordUsage(
  ctx: QuotaCheckContext
): Promise<void> {
  const { userId, plan, orgId, skillAccessLevel, skillName } = ctx;
  const today = todayUTC();
  const useOrgPool = plan === "team" && orgId != null;

  // Parse existing breakdown JSON, increment skill count
  const existingUsage = await prisma.rateLimitUsage.findFirst({
    where: useOrgPool
      ? { orgId, userId: null, date: today, skillAccessLevel }
      : { userId, orgId: null, date: today, skillAccessLevel },
  });

  // SCAN-E: JSON.parse can throw if skillBreakdown contains malformed JSON from
  // a previous bad write. Reset to empty rather than crashing recordUsage.
  let breakdown: Record<string, number> = {};
  if (existingUsage?.skillBreakdown) {
    try {
      breakdown = JSON.parse(existingUsage.skillBreakdown) as Record<string, number>;
    } catch {
      console.warn(
        "[entitlements] Malformed skillBreakdown JSON — resetting to empty.",
        existingUsage.skillBreakdown.slice(0, 120)
      );
    }
  }

  if (skillName) {
    breakdown[skillName] = (breakdown[skillName] ?? 0) + 1;
  }

  await prisma.rateLimitUsage.upsert({
    where: { userId_orgId_date_skillAccessLevel: useOrgPool
      ? { userId: null as any, orgId, date: today, skillAccessLevel }
      : { userId, orgId: null as any, date: today, skillAccessLevel }
    },
    update: {
      count: { increment: 1 },
      skillBreakdown: JSON.stringify(breakdown),
    },
    create: {
      userId: useOrgPool ? null : userId,
      orgId: useOrgPool ? orgId : null,
      date: today,
      skillAccessLevel,
      count: 1,
      skillBreakdown: JSON.stringify(breakdown),
    },
  });

  // Increment global activation counter on the skill record
  if (skillName) {
    const normalized = skillName.replace(/-/g, "_");
    const hyphenated = skillName.replace(/_/g, "-");
    await prisma.skill.updateMany({
      where: {
        OR: [
          { skillName },
          { skillName: normalized },
          { skillName: hyphenated },
        ],
      },
      data: { activationCount: { increment: 1 } },
    }).catch(() => null); // Non-blocking
  }
}

// ─── API Key Validation ───────────────────────────────────────────────────────

export async function validateApiKey(rawKey: string): Promise<{
  valid: boolean;
  userId?: string;
  plan?: Plan;
  orgId?: string | null;
  scope?: string;
}> {
  const hash = await sha256(rawKey);

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash: hash },
    include: {
      user: {
        select: {
          id: true,
          role: true,
          subscription: {
            select: {
              id: true, plan: true, status: true, paymentProvider: true,
              paymentSubscriptionId: true, currentPeriodEnd: true,
            },
          },
          orgMemberships: {
            where: { joinedAt: { not: null } },
            select: { orgId: true },
            take: 1,
          },
        },
      },
    },
  });

  if (!apiKey) return { valid: false };
  if (apiKey.revokedAt) return { valid: false };
  if (apiKey.expiresAt && apiKey.expiresAt < new Date()) return { valid: false };

  // Update last-used timestamp (non-blocking)
  prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => null);

  const isAdmin = apiKey.user.role === "admin";
  if (!isAdmin) {
    await expireOneOffPaystackPeriodIfNeeded(apiKey.user.subscription);
  }
  return {
    valid: true,
    userId: apiKey.userId,
    plan: (isAdmin ? "enterprise" : effectivePlanAfterOneOffPaystackExpiry(apiKey.user.subscription)) as Plan,
    orgId: apiKey.user.orgMemberships[0]?.orgId ?? null,
    scope: apiKey.scope,
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayUTC(): string {
  return new Date().toISOString().split("T")[0];
}

function tomorrowMidnightUTC(): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function formatResetTime(date: Date): string {
  const diffMs = date.getTime() - Date.now();
  const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
  const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (diffHrs > 0) return `in ${diffHrs}h ${diffMins}m`;
  return `in ${diffMins}m`;
}

async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
