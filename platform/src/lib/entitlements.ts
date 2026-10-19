/**
 * SkillOS Labs Inc Platform — Entitlement Service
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
import { isAccountActive } from "@/lib/account-status";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";
import { invalidateUserDashboardStats, invalidateOrgDashboardStats } from "@/lib/aggregated-stats";
import { redisGet, redisSet, redisDel } from "@/lib/redis-client";
import { invalidateSkillCache } from "@/lib/skill-reader";
import { recordActivationTelemetry } from "@/lib/telemetry/activation-stream";
import { isPlan, resolveEffectivePlan, resolveFounderSelectedPlan, type Plan } from "@/lib/plan-registry";
export { isPlan, PLAN_IDS, type Plan } from "@/lib/plan-registry";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SkillAccessLevel = "ordinary" | "premium" | "enterprise_only";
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
  /** Set only by server callers after resolving PlatformOwnership from trusted state. */
  founderAccess?: boolean;
}

// ─── Plan Access Matrix ───────────────────────────────────────────────────────

export const PLAN_ACCESS: Record<Plan, Set<SkillAccessLevel>> = {
  free: new Set(["ordinary"]),
  pro: new Set(["ordinary", "premium"]),
  team: new Set(["ordinary", "premium"]),
  enterprise: new Set(["ordinary", "premium", "enterprise_only"]),
};

// ─── Default Policies (fallback if DB policies not found) ────────────────────

export const DEFAULT_QUOTAS: Record<Plan, Record<"ordinary" | "premium", number>> = {
  free: { ordinary: 50, premium: 0 },
  pro: { ordinary: 500, premium: 50 },
  team: { ordinary: 2000, premium: 200 },
  enterprise: { ordinary: -1, premium: -1 },
};

export function describePlanEntitlements(plan: Plan): { accessLevels: SkillAccessLevel[]; quotas: Record<"ordinary" | "premium", number> } {
  return { accessLevels: [...PLAN_ACCESS[plan]], quotas: DEFAULT_QUOTAS[plan] };
}

/** Platform ownership grants product access independently of commercial billing. */
export const FOUNDER_ACCESS_POLICY = {
  source: "platform_ownership",
  accessLevels: ["ordinary", "premium", "enterprise_only"] as SkillAccessLevel[],
  dailyQuota: -1,
  nonExpiring: true,
} as const;

export function describeEffectiveEntitlements(plan: Plan, founderAccess: boolean) {
  if (founderAccess) {
    return {
      accessLevels: [...FOUNDER_ACCESS_POLICY.accessLevels],
      quotas: { ordinary: FOUNDER_ACCESS_POLICY.dailyQuota, premium: FOUNDER_ACCESS_POLICY.dailyQuota },
      source: FOUNDER_ACCESS_POLICY.source,
    };
  }
  return { ...describePlanEntitlements(plan), source: "subscription_or_override" as const };
}

// ─── Core Check ───────────────────────────────────────────────────────────────

export async function checkEntitlement(
  ctx: QuotaCheckContext
): Promise<EntitlementResult> {
  const { userId, plan, orgId, skillAccessLevel, skillName } = ctx;

  // This flag is set only after the request boundary resolves the persisted owner capability.
  if (ctx.founderAccess) return { allowed: true, remaining: FOUNDER_ACCESS_POLICY.dailyQuota };

  // Administrator access is authorization, not a paid subscription entitlement.
  // Only an enterprise subscription receives the enterprise-wide bypass.
  if (plan === "enterprise") {
    return { allowed: true, remaining: -1 };
  }

  // 1. Enterprise_only skill — only an enterprise plan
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
    where: {
      userId_orgId_date_skillAccessLevel: useOrgPool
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

  // Streaming Telemetry & Materialized Counter Architecture:
  // Decouples high-throughput activations from DB lock contention ("The One Decision Requiring Revisit As The System Grows").
  if (skillName) {
    void recordActivationTelemetry({
      userId,
      orgId,
      skillName,
      source: "mcp",
      plan,
      skillAccessLevel,
    }).catch(() => null);

    // Invalidate cached skill list so dynamic activation counts appear immediately platform-wide
    try {
      invalidateSkillCache();
    } catch {
      // Non-fatal
    }
  }

  // Record direct skill activation row for user dashboard activity and analytics (non-blocking)
  if (skillName && userId) {
    void prisma.skillActivation.create({
      data: {
        userId,
        skillName,
        source: "mcp",
      },
    }).catch((err) => {
      console.warn("[entitlements] Failed to record skill activation event:", err instanceof Error ? err.message : "unknown");
    });

    void invalidateUserDashboardStats(userId).catch(() => null);
    if (orgId) {
      void invalidateOrgDashboardStats(orgId).catch(() => null);
    }
  }
}


// ─── API Key Validation ───────────────────────────────────────────────────────

export interface ValidateApiKeyResult {
  valid: boolean;
  userId?: string;
  role?: string;
  founderAccess?: boolean;
  plan?: Plan;
  orgId?: string | null;
  scope?: string;
  keyId?: string;
}

const API_KEY_CACHE_TTL_SECONDS = 120; // 2 minutes cache for high-throughput MCP/agent calls
const API_KEY_TOUCH_INTERVAL_SECONDS = 300; // 5 minutes throttle on lastUsedAt writes

export async function invalidateApiKeyCache(keyHash: string): Promise<void> {
  await redisDel([`auth:apikey:${keyHash}`, `auth:apikey:hash:${keyHash}`]).catch(() => null);
}

export async function validateApiKey(rawKey: string): Promise<ValidateApiKeyResult> {
  const hash = await sha256(rawKey);
  const cacheKey = `auth:apikey:${hash}`;

  // 1. Fast tiered cache check
  try {
    const cached = await redisGet(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as ValidateApiKeyResult & { expiresAt?: string | null };
      let accountState: {
        accountStatus: string;
        role: string;
        platformOwnership: { id: string } | null;
        subscription: { plan: string; status: string; paymentProvider: string | null; paymentSubscriptionId: string | null; currentPeriodEnd: Date | null } | null;
        founderSubscriptionSelection: { selectedPlan: string; startsAt: Date; endsAt: Date | null } | null;
        accessOverrides: { plan: string }[];
      } | null = null;
      if (parsed.valid && parsed.keyId) {
        // Enforce expiry even for cached results — the cache TTL (120 s) means
        // an expired key could otherwise authenticate for up to 2 more minutes.
        if (parsed.expiresAt && new Date(parsed.expiresAt) < new Date()) {
          // Evict the stale positive cache entry so the next call goes to DB
          void redisDel(cacheKey).catch(() => null);
          void redisSet(cacheKey, JSON.stringify({ valid: false }), 15).catch(() => null);
          return { valid: false };
        }

        // Account status is authoritative; do not let a cached key survive suspension.
        accountState = parsed.userId ? await prisma.user.findUnique({
          where: { id: parsed.userId },
          select: {
            accountStatus: true,
            role: true,
            platformOwnership: { select: { id: true } },
            subscription: { select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true } },
            founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
            accessOverrides: {
              where: { status: "active", startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
              orderBy: { createdAt: "desc" }, take: 1, select: { plan: true },
            },
          },
        }) : null;
        if (!isAccountActive(accountState?.accountStatus)) {
          void redisDel(cacheKey).catch(() => null);
          return { valid: false };
        }

        // Touch lastUsedAt asynchronously throttled to once every 5 minutes
        const touchKey = `auth:apikey:touched:${parsed.keyId}`;
        const touched = await redisGet(touchKey);
        if (!touched) {
          void redisSet(touchKey, "1", API_KEY_TOUCH_INTERVAL_SECONDS).catch(() => null);
          prisma.apiKey.update({
            where: { id: parsed.keyId },
            data: { lastUsedAt: new Date() },
          }).catch(() => null);
        }
      }
      // Strip the internal expiresAt field before returning to callers
      const { expiresAt: _exp, ...clientResult } = parsed;
      void _exp; // suppress unused var lint
      const isOwner = Boolean(accountState?.platformOwnership);
      const currentPlan = isOwner
        ? resolveFounderSelectedPlan(
            effectivePlanAfterOneOffPaystackExpiry(accountState?.subscription ?? null),
            accountState?.accessOverrides[0]?.plan,
            accountState?.founderSubscriptionSelection
              ? { plan: accountState.founderSubscriptionSelection.selectedPlan, startsAt: accountState.founderSubscriptionSelection.startsAt, endsAt: accountState.founderSubscriptionSelection.endsAt }
              : null,
          )
        : resolveEffectivePlan(
            effectivePlanAfterOneOffPaystackExpiry(accountState?.subscription ?? null),
            accountState?.accessOverrides[0]?.plan,
          );
      return {
        ...clientResult,
        role: isOwner ? "platform_owner" : accountState?.role ?? "user",
        founderAccess: isOwner,
        plan: currentPlan,
      } as ValidateApiKeyResult;
    }
  } catch {
    // Redis unavailable — gracefully proceed to direct database lookup
  }

  // 2. Direct database lookup
  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash: hash },
    include: {
      user: {
        select: {
          id: true,
          role: true,
          accountStatus: true,
          platformOwnership: { select: { id: true } },
          founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
          subscription: {
            select: {
              id: true, plan: true, status: true, paymentProvider: true,
              paymentSubscriptionId: true, currentPeriodEnd: true,
            },
          },
          accessOverrides: {
            where: { status: { in: ["active", "scheduled"] }, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { plan: true },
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

  if (!apiKey || apiKey.revokedAt || !isAccountActive(apiKey.user.accountStatus) || (apiKey.expiresAt && apiKey.expiresAt < new Date())) {
    // Cache negative lookup briefly (15s) to defend against brute-force invalid key floods
    void redisSet(cacheKey, JSON.stringify({ valid: false }), 15).catch(() => null);
    return { valid: false };
  }

  // Throttled last-used timestamp update
  const touchKey = `auth:apikey:touched:${apiKey.id}`;
  void redisSet(touchKey, "1", API_KEY_TOUCH_INTERVAL_SECONDS).catch(() => null);
  prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  }).catch(() => null);

  await expireOneOffPaystackPeriodIfNeeded(apiKey.user.subscription);

  const ownerCapability = Boolean(apiKey.user.platformOwnership);
  const selectedPlan = ownerCapability ? resolveFounderSelectedPlan(
    effectivePlanAfterOneOffPaystackExpiry(apiKey.user.subscription),
    apiKey.user.accessOverrides[0]?.plan,
    apiKey.user.founderSubscriptionSelection
      ? {
          plan: apiKey.user.founderSubscriptionSelection.selectedPlan,
          startsAt: apiKey.user.founderSubscriptionSelection.startsAt,
          endsAt: apiKey.user.founderSubscriptionSelection.endsAt,
        }
      : null,
  ) : resolveEffectivePlan(
    effectivePlanAfterOneOffPaystackExpiry(apiKey.user.subscription),
    apiKey.user.accessOverrides[0]?.plan,
  );
  const result: ValidateApiKeyResult = {
    valid: true,
    userId: apiKey.userId,
    role: ownerCapability ? "platform_owner" : apiKey.user.role,
    founderAccess: ownerCapability,
    plan: selectedPlan,
    orgId: apiKey.user.orgMemberships[0]?.orgId ?? null,
    scope: apiKey.scope,
    keyId: apiKey.id,
  };

  // Cache successful validation in Redis with 120s TTL.
  // Include expiresAt so the cache path can enforce expiry without a DB round-trip.
  const cachePayload = {
    ...result,
    expiresAt: apiKey.expiresAt?.toISOString() ?? null,
  };
  void redisSet(cacheKey, JSON.stringify(cachePayload), API_KEY_CACHE_TTL_SECONDS).catch(() => null);

  return result;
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
