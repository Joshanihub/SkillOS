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
 *   - Each plan uses the saved daily quota policy or the shared code fallback
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { emitServerFunnelEvent } from "@/lib/analytics";
import { Prisma } from "@prisma/client";
import { isAccountActive } from "@/lib/account-status";
import { effectivePlanAfterOneOffPaystackExpiry, expireOneOffPaystackPeriodIfNeeded } from "@/lib/subscription-lifecycle";
import { invalidateUserDashboardStats, invalidateOrgDashboardStats } from "@/lib/aggregated-stats";
import { redisGet, redisSet, redisDel } from "@/lib/redis-client";
import { invalidateSkillCache } from "@/lib/skill-reader";
import { recordActivationTelemetry } from "@/lib/telemetry/activation-stream";
import { isPlan, resolveEffectivePlan, resolveFounderSelectedPlan, type Plan } from "@/lib/plan-registry";
import { getApiKeyCacheKey, parseApiKeyCacheResult } from "@/lib/api-key-cache";
import { activeApiKeyUserWhere, isApiKeyExpired } from "@/lib/api-key-state";
import { sendQuotaWarningEmail } from "@/lib/email";
import { crossesQuotaWarningThreshold, getQuotaWarningThreshold } from "@/lib/quota-warning-policy";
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
  /** Internal side-effect marker; API handlers intentionally do not expose it. */
  quotaWarningEmailDue?: boolean;
}

export class EntitlementQuotaUnavailableError extends Error {
  constructor(message = "Usage quota could not be reserved safely.") {
    super(message);
    this.name = "EntitlementQuotaUnavailableError";
  }
}

export interface QuotaCheckContext {
  userId: string;
  plan: Plan;
  orgId: string | null;
  skillAccessLevel: SkillAccessLevel;
  skillName?: string;
  role?: string;
  /** Set only by server callers after resolving PlatformOwnership from trusted state. */
  founderAccess?: boolean;
  /** Source label used for activation telemetry and audit reporting. */
  source?: string;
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

export type PlanQuotaMatrix = Record<Plan, Record<"ordinary" | "premium", number>>;

/** Resolve the same database overrides and code defaults used by entitlement checks. */
export async function loadPlanQuotaMatrix(): Promise<PlanQuotaMatrix> {
  const matrix: PlanQuotaMatrix = {
    free: { ...DEFAULT_QUOTAS.free },
    pro: { ...DEFAULT_QUOTAS.pro },
    team: { ...DEFAULT_QUOTAS.team },
    enterprise: { ...DEFAULT_QUOTAS.enterprise },
  };

  const policies = await prisma.rateLimitPolicy.findMany({
    where: { plan: { in: ["free", "pro", "team", "enterprise"] }, skillAccessLevel: { in: ["ordinary", "premium"] } },
    select: { plan: true, skillAccessLevel: true, dailyQuota: true },
  }).catch((error: unknown) => {
    throw new EntitlementQuotaUnavailableError(
      error instanceof Error ? `Could not load configured quota policies: ${error.message}` : undefined,
    );
  });

  for (const policy of policies) {
    if ((policy.plan === "free" || policy.plan === "pro" || policy.plan === "team" || policy.plan === "enterprise") &&
        (policy.skillAccessLevel === "ordinary" || policy.skillAccessLevel === "premium")) {
      matrix[policy.plan][policy.skillAccessLevel] = policy.dailyQuota;
    }
  }

  return matrix;
}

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
  ctx: QuotaCheckContext,
  transaction?: Prisma.TransactionClient,
): Promise<EntitlementResult> {
  const { userId, plan, orgId, skillAccessLevel, skillName } = ctx;
  const database = transaction ?? prisma;

  // This flag is set only after the request boundary resolves the persisted owner capability.
  if (ctx.founderAccess) return { allowed: true, remaining: FOUNDER_ACCESS_POLICY.dailyQuota };

  // 1. Enterprise_only skill — only an enterprise plan
  if (skillAccessLevel === "enterprise_only") {
    if (plan !== "enterprise") {
      return {
        allowed: false,
        reason: "plan_insufficient",
        upgradeUrl: "/pricing?highlight=enterprise",
      };
    }
    // Enterprise-only access is included in Enterprise; the ordinary and
    // premium activation policies still apply to those access levels.
    return { allowed: true, remaining: -1 };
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

  // Get policy from DB (falls back to the shared plan defaults)
  const policy = await database.rateLimitPolicy.findUnique({
    where: { plan_skillAccessLevel: { plan, skillAccessLevel } },
  }).catch((error: unknown) => {
    throw new EntitlementQuotaUnavailableError(
      error instanceof Error ? `Could not load the configured quota policy: ${error.message}` : undefined,
    );
  });

  const dailyQuota =
    policy?.dailyQuota ??
    (skillAccessLevel === "ordinary" || skillAccessLevel === "premium"
      ? DEFAULT_QUOTAS[plan][skillAccessLevel]
      : 10);

  if (!Number.isInteger(dailyQuota) || dailyQuota < -1) {
    throw new EntitlementQuotaUnavailableError("The configured daily quota is invalid.");
  }

  // Unlimited
  if (dailyQuota === -1) return { allowed: true, remaining: -1 };

  // Get current usage
  const usageWhere = poolKey
    ? { orgId: poolKey, userId: null, date: today, skillAccessLevel }
    : { userId, orgId: null, date: today, skillAccessLevel };

  const usage = await database.rateLimitUsage.findFirst({ where: usageWhere });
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
  const warningThreshold = getQuotaWarningThreshold(dailyQuota) ?? Number.POSITIVE_INFINITY;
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

// ─── Atomic Quota Consumption ─────────────────────────────────────────────────

function parseSkillBreakdowns(records: Array<{ skillBreakdown: string }>): Record<string, number> {
  const combined: Record<string, number> = {};
  for (const record of records) {
    try {
      const parsed: unknown = JSON.parse(record.skillBreakdown);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      for (const [name, count] of Object.entries(parsed)) {
        if (Number.isSafeInteger(count) && Number(count) >= 0) {
          combined[name] = (combined[name] ?? 0) + Number(count);
        }
      }
    } catch {
      // A malformed historical breakdown must not block a valid quota reservation.
    }
  }
  return combined;
}

async function recordActivationSideEffects(ctx: QuotaCheckContext): Promise<void> {
  const { userId, plan, orgId, skillAccessLevel, skillName } = ctx;
  if (!skillName) return;
  const source = ctx.source ?? "mcp";
  const activationEventId = randomUUID();

  // The immediate insert and buffered telemetry represent the same event. Reuse
  // one primary key so the telemetry batch's skipDuplicates prevents double-counting.
  void recordActivationTelemetry({ id: activationEventId, userId, orgId, skillName, source, plan, skillAccessLevel }).catch(() => null);
  try { invalidateSkillCache(); } catch { /* Cache invalidation is best-effort. */ }

  void prisma.skillActivation.create({ data: { id: activationEventId, userId, skillName, source } }).then(async () => {
    try {
      const priorCount = await prisma.skillActivation.count({ where: { userId } });
      if (priorCount === 1) {
        void emitServerFunnelEvent("mcp_first_activation", { userId, skillName });
      }
    } catch {}
  }).catch((err) => {
    console.warn("[entitlements] Failed to record skill activation event:", err instanceof Error ? err.message : "unknown");
  });
  void invalidateUserDashboardStats(userId).catch(() => null);
  if (orgId) void invalidateOrgDashboardStats(orgId).catch(() => null);
}

/**
 * Same-process requests for one quota bucket wait before opening a database
 * transaction. PostgreSQL advisory locks remain the cross-instance source of
 * truth; this queue only prevents one server process from filling its own
 * connection pool with transactions that are all waiting for the same bucket.
 */
const inProcessEntitlementQueues = new Map<string, Promise<void>>();

async function runInEntitlementBucketQueue<T>(bucketKey: string, operation: () => Promise<T>): Promise<T> {
  const previous = inProcessEntitlementQueues.get(bucketKey) ?? Promise.resolve();
  let releaseCurrent!: () => void;
  const currentSlot = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const queuedTail = previous.then(() => currentSlot);
  inProcessEntitlementQueues.set(bucketKey, queuedTail);

  await previous;
  try {
    return await operation();
  } finally {
    releaseCurrent();
    if (inProcessEntitlementQueues.get(bucketKey) === queuedTail) {
      inProcessEntitlementQueues.delete(bucketKey);
    }
  }
}

/**
 * Atomically enforce and consume one activation. A PostgreSQL transaction-scoped
 * advisory lock serializes requests for the same user/org, UTC day, and access
 * level, including the first insert when no usage row exists yet. Read Committed
 * gives the post-lock query a fresh statement snapshot. If the quota store cannot
 * reserve the activation, this throws and callers must deny access.
 */
export async function consumeEntitlement(
  ctx: QuotaCheckContext,
  outerTransaction?: Prisma.TransactionClient,
): Promise<EntitlementResult> {
  if (outerTransaction) return consumeEntitlementUnlocked(ctx, outerTransaction);

  const dateBucket = todayUTC();
  const useOrgPool = ctx.plan === "team" && ctx.orgId != null;
  const bucketIdentity = useOrgPool ? `org:${ctx.orgId}` : `user:${ctx.userId}`;
  const bucketKey = `${bucketIdentity}:${dateBucket}:${ctx.skillAccessLevel}`;
  return runInEntitlementBucketQueue(bucketKey, () => consumeEntitlementUnlocked(ctx));
}

async function consumeEntitlementUnlocked(
  ctx: QuotaCheckContext,
  outerTransaction?: Prisma.TransactionClient,
): Promise<EntitlementResult> {
  const preliminary = await checkEntitlement(ctx, outerTransaction);
  if (!preliminary.allowed) return preliminary;

  const today = todayUTC();
  const useOrgPool = ctx.plan === "team" && ctx.orgId != null;
  const usageWhere = useOrgPool
    ? { orgId: ctx.orgId, userId: null, date: today, skillAccessLevel: ctx.skillAccessLevel }
    : { userId: ctx.userId, orgId: null, date: today, skillAccessLevel: ctx.skillAccessLevel };
  const bucketIdentity = useOrgPool ? `org:${ctx.orgId}` : `user:${ctx.userId}`;
  const bucketLockKey = `${bucketIdentity}:${today}:${ctx.skillAccessLevel}`;
  const dailyQuota = preliminary.dailyQuota ?? -1;
  const resetAt = tomorrowMidnightUTC();

  if (!Number.isInteger(dailyQuota) || dailyQuota < -1) {
    throw new EntitlementQuotaUnavailableError("The configured daily quota is invalid.");
  }

  const reserveQuota = async (transaction: Prisma.TransactionClient): Promise<EntitlementResult> => {
    await transaction.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${bucketLockKey}), hashtext('skillos-entitlement-quota'))::text AS lock_acquired`);
    const usageRows = await transaction.rateLimitUsage.findMany({ where: usageWhere });
    const currentCount = usageRows.reduce((sum, row) => sum + row.count, 0);

    if (dailyQuota !== -1 && currentCount >= dailyQuota) {
      return {
        allowed: false,
        reason: "rate_limit_exceeded" as const,
        remaining: 0,
        dailyQuota,
        resetAt,
        upgradeUrl: "/pricing?highlight=pro",
      };
    }

    const breakdown = parseSkillBreakdowns(usageRows);
    if (ctx.skillName) breakdown[ctx.skillName] = (breakdown[ctx.skillName] ?? 0) + 1;
    const nextBreakdown = JSON.stringify(breakdown);
    const existing = usageRows[0];

    if (existing) {
      await transaction.rateLimitUsage.update({
        where: { id: existing.id },
        data: { count: { increment: 1 }, skillBreakdown: nextBreakdown },
      });
    } else {
      await transaction.rateLimitUsage.create({
        data: {
          userId: useOrgPool ? null : ctx.userId,
          orgId: useOrgPool ? ctx.orgId : null,
          date: today,
          skillAccessLevel: ctx.skillAccessLevel,
          count: 1,
          skillBreakdown: nextBreakdown,
        },
      });
    }

    const remaining = dailyQuota === -1 ? -1 : dailyQuota - currentCount - 1;
    const warningThreshold = getQuotaWarningThreshold(dailyQuota) ?? Number.POSITIVE_INFINITY;
    if (dailyQuota !== -1 && currentCount + 1 >= warningThreshold) {
      return {
        allowed: true,
        reason: "quota_warning" as const,
        remaining,
        dailyQuota,
        resetAt,
        warningMessage: `You've used ${currentCount + 1} of ${dailyQuota} daily skill activations. Resets ${formatResetTime(resetAt)}.`,
        quotaWarningEmailDue: crossesQuotaWarningThreshold(currentCount, dailyQuota),
      };
    }

    return { allowed: true, remaining, dailyQuota };
  };

  let result: EntitlementResult;
  try {
    result = outerTransaction
      ? await reserveQuota(outerTransaction)
      : await prisma.$transaction(reserveQuota, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error: unknown) {
    throw new EntitlementQuotaUnavailableError(error instanceof Error ? error.message : undefined);
  }

  if (result.allowed && !outerTransaction) {
    await recordActivationSideEffects(ctx);
    await sendQuotaWarningIfDue(ctx, result);
  }
  return result;
}

async function sendQuotaWarningIfDue(ctx: QuotaCheckContext, entitlement: EntitlementResult): Promise<void> {
  if (!entitlement.quotaWarningEmailDue || !entitlement.dailyQuota || !entitlement.resetAt) return;
  try {
    const user = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { email: true, name: true, settings: { select: { alertQuotas: true } } },
    });
    if (!user?.email || user.settings?.alertQuotas === false) return;
    await sendQuotaWarningEmail({
      user: { email: user.email, name: user.name },
      plan: ctx.plan,
      skillAccessLevel: ctx.skillAccessLevel,
      usedCount: entitlement.dailyQuota - (entitlement.remaining ?? 0),
      maxLimit: entitlement.dailyQuota,
      resetAt: entitlement.resetAt,
    });
  } catch (error) {
    console.error("[entitlements] Quota-warning recipient or preference lookup failed.", {
      component: "quota-warning-email",
      check: "user-preference-read",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

/** Emit best-effort activation telemetry after the transaction that consumed quota commits. */
export async function recordConsumedEntitlementSideEffects(
  ctx: QuotaCheckContext,
  entitlement?: EntitlementResult,
): Promise<void> {
  await recordActivationSideEffects(ctx);
  if (entitlement) await sendQuotaWarningIfDue(ctx, entitlement);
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

export async function invalidateApiKeyCache(keyHash: string): Promise<boolean> {
  return redisDel([`auth:apikey:${keyHash}`, `auth:apikey:hash:${keyHash}`]).catch(() => false);
}

export async function validateApiKey(rawKey: string): Promise<ValidateApiKeyResult> {
  const hash = await sha256(rawKey);
  const cacheKey = getApiKeyCacheKey(hash);

  // 1. Fast tiered cache check
  try {
    const cached = await redisGet(cacheKey);
    if (cached) {
      const parsed = parseApiKeyCacheResult(cached);
      if (!parsed) {
        void redisDel(cacheKey).catch(() => null);
        throw new Error("Invalid API key cache entry.");
      }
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
        if (isApiKeyExpired(parsed.expiresAt)) {
          // Evict the stale positive cache entry so the next call goes to DB
          void redisDel(cacheKey).catch(() => null);
          void redisSet(cacheKey, JSON.stringify({ valid: false }), 15).catch(() => null);
          return { valid: false };
        }

        // Account status is authoritative; do not let a cached key survive suspension.
        accountState = parsed.userId && parsed.keyId ? await prisma.user.findFirst({
          where: activeApiKeyUserWhere(parsed.userId, parsed.keyId),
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

  if (!apiKey || apiKey.revokedAt || !isAccountActive(apiKey.user.accountStatus) || isApiKeyExpired(apiKey.expiresAt)) {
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
