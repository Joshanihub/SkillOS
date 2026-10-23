import { revalidateTag, unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { DEFAULT_QUOTAS, type Plan } from "@/lib/entitlements";
import { redisGet, redisSet, redisDel } from "@/lib/redis-client";
import { getAllSkills } from "@/lib/skill-reader";
import { getUserActivationCount } from "@/lib/telemetry/activation-stream";

export interface AdminOverviewStats {
  totalUsers: number;
  subscriptionsByPlan: Array<{ plan: string; count: number }>;
  totalActivationsToday: number;
  pendingContributions: number;
  pendingStudioRecordings: number;
  recentAudit: Array<{ id: string; action: string; targetType: string; targetId: string; createdAt: Date }>;
  skillCount: number;
  dataAvailable: boolean;
}

export interface UserJudgmentStats {
  total: number;
  comparisons: number;
  aligned: number;
  withOutcome: number;
  aiWithOutcome: number;
  aiCorrect: number;
}

export interface DashboardUsageStats {
  ordinaryUsed: number;
  ordinaryQuota: number | null;
  premiumUsed: number;
  premiumQuota: number | null;
  recentSkills: Array<{ name: string; count: number; ago: string }>;
  resetHours: number;
  activatedSkillCount: number;
}

// In-Memory L1 Cache with TTL eviction
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const memoryCache = new Map<string, CacheEntry<unknown>>();

function getMemoryCache<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setMemoryCache<T>(key: string, data: T, ttlSeconds: number): void {
  // Cap memory size to prevent memory leaks under massive user sets
  if (memoryCache.size >= 10_000) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { data, expiresAt: Date.now() + ttlSeconds * 1000 });
}

function delMemoryCache(key: string): void {
  memoryCache.delete(key);
}

// ─────────────────────────────────────────────────────────────────────────────
// Judgment Stats Aggregation
// ─────────────────────────────────────────────────────────────────────────────

async function computeUserJudgmentStatsDirect(userId: string): Promise<UserJudgmentStats> {
  const [total, comparisons, aligned, withOutcome, aiWithOutcome, aiCorrect] = await Promise.all([
    prisma.decisionRecord.count({
      where: { humanDecidedById: userId, idempotencyKey: { not: { startsWith: "demo-decision-" } } },
    }),
    prisma.decisionRecord.count({
      where: { humanDecidedById: userId, idempotencyKey: { not: { startsWith: "demo-decision-" } }, aiRecommendation: { not: null }, alignedWithAi: { not: null } },
    }),
    prisma.decisionRecord.count({
      where: { humanDecidedById: userId, idempotencyKey: { not: { startsWith: "demo-decision-" } }, aiRecommendation: { not: null }, alignedWithAi: true },
    }),
    prisma.decisionRecord.count({
      where: { humanDecidedById: userId, idempotencyKey: { not: { startsWith: "demo-decision-" } }, outcomeRecordedAt: { not: null } },
    }),
    prisma.decisionRecord.count({
      where: { humanDecidedById: userId, idempotencyKey: { not: { startsWith: "demo-decision-" } }, aiRecommendation: { not: null }, outcomeRecordedAt: { not: null } },
    }),
    prisma.decisionRecord.count({
      where: {
        humanDecidedById: userId,
        idempotencyKey: { not: { startsWith: "demo-decision-" } },
        outcomeRecordedAt: { not: null },
        aiRecommendation: { not: null },
        outcomeAiWasCorrect: true,
      },
    }),
  ]);

  return { total, comparisons, aligned, withOutcome, aiWithOutcome, aiCorrect };
}

/**
 * Returns aggregated stats for a user's logged decisions.
 * Layered resolution:
 * 1. Process L1 in-memory cache (<1ms)
 * 2. Distributed L2 Redis cache (<5ms)
 * 3. Next.js tagged cache
 * 4. Parallel database count queries
 */
export async function getAggregatedUserJudgmentStats(userId: string): Promise<UserJudgmentStats> {
  const cacheKey = `stats:judgment:${userId}`;

  // 1. L1 Memory Check
  const l1 = getMemoryCache<UserJudgmentStats>(cacheKey);
  if (l1) return l1;

  // 2. L2 Redis Check
  try {
    const redisVal = await redisGet(cacheKey);
    if (redisVal) {
      const parsed = JSON.parse(redisVal) as UserJudgmentStats;
      setMemoryCache(cacheKey, parsed, 120);
      return parsed;
    }
  } catch {
    // Non-fatal, proceed to Next.js / DB
  }

  // 3. Next.js Cached compute with tag
  const cachedFn = unstable_cache(
    async () => computeUserJudgmentStatsDirect(userId),
    [cacheKey],
    { tags: [`user-judgment-stats-${userId}`], revalidate: 300 }
  );

  const stats = await cachedFn();

  // Populate L1 & L2
  setMemoryCache(cacheKey, stats, 120);
  void redisSet(cacheKey, JSON.stringify(stats), 300).catch(() => null);

  return stats;
}

function safeRevalidateTag(tag: string): void {
  try {
    revalidateTag(tag, "max");
  } catch {
    // revalidateTag may not be in request context in background workers
  }
}

/**
 * Invalidate judgment stats cache upon new decision or outcome write
 */
export async function invalidateUserJudgmentStats(userId: string): Promise<void> {
  const cacheKey = `stats:judgment:${userId}`;
  delMemoryCache(cacheKey);
  await redisDel(cacheKey).catch(() => null);

  safeRevalidateTag(`user-judgment-stats-${userId}`);
  safeRevalidateTag("decision-accountability-summary");
}

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard Usage & Quotas Aggregation
// ─────────────────────────────────────────────────────────────────────────────

function formatAgo(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(diff / 3600000);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

async function computeDashboardUsageDirect(
  userId: string,
  plan: string,
  todayISO: string
): Promise<DashboardUsageStats> {
  const [
    ordinaryToday,
    premiumToday,
    ordinaryPolicy,
    premiumPolicy,
    recentActivations,
    activatedSkillCount,
  ] = await Promise.all([
    prisma.rateLimitUsage.aggregate({
      where: {
        userId,
        date: todayISO,
        skillAccessLevel: "ordinary",
      },
      _sum: { count: true },
    }),
    plan === "free"
      ? Promise.resolve(null)
      : prisma.rateLimitUsage.aggregate({
          where: {
            userId,
            date: todayISO,
            skillAccessLevel: "premium",
          },
          _sum: { count: true },
        }),
    prisma.rateLimitPolicy.findUnique({
      where: { plan_skillAccessLevel: { plan, skillAccessLevel: "ordinary" } },
    }),
    plan === "free"
      ? Promise.resolve(null)
      : prisma.rateLimitPolicy.findUnique({
          where: { plan_skillAccessLevel: { plan, skillAccessLevel: "premium" } },
        }),
    prisma.skillActivation.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { skillName: true, createdAt: true },
    }),
    getUserActivationCount(userId),
  ]);

  const skillCounts = recentActivations.reduce<Record<string, { count: number; lastUsed: Date }>>(
    (acc, activation) => {
      const normalizedName = activation.skillName.replace(/-/g, "_").toLowerCase();
      if (!acc[normalizedName]) {
        acc[normalizedName] = { count: 0, lastUsed: activation.createdAt };
      }
      acc[normalizedName].count++;
      return acc;
    },
    {}
  );

  // Fallback to rateLimitUsage skill breakdown if direct skillActivation rows are absent
  if (Object.keys(skillCounts).length === 0) {
    try {
      const rateLimits = await prisma.rateLimitUsage.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { skillBreakdown: true, updatedAt: true },
      });
      for (const rl of rateLimits) {
        if (rl.skillBreakdown) {
          try {
            const parsed = JSON.parse(rl.skillBreakdown) as Record<string, number>;
            for (const [sName, sCount] of Object.entries(parsed)) {
              const norm = sName.replace(/-/g, "_").toLowerCase();
              if (!skillCounts[norm]) {
                skillCounts[norm] = { count: sCount, lastUsed: rl.updatedAt };
              }
            }
          } catch {
            // ignore JSON parse error
          }
        }
      }
    } catch {
      // non-fatal
    }
  }

  const nextReset = new Date();
  nextReset.setUTCDate(nextReset.getUTCDate() + 1);
  nextReset.setUTCHours(0, 0, 0, 0);

  const defaultOrdinary = DEFAULT_QUOTAS[plan as Plan]?.ordinary ?? 50;
  const defaultPremium = DEFAULT_QUOTAS[plan as Plan]?.premium ?? 0;

  const effectiveActivatedCount = Math.max(
    activatedSkillCount,
    Object.keys(skillCounts).length,
    (ordinaryToday._sum.count ?? 0) + (premiumToday?._sum.count ?? 0)
  );

  return {
    ordinaryUsed: ordinaryToday._sum.count ?? 0,
    ordinaryQuota: ordinaryPolicy?.dailyQuota ?? defaultOrdinary,
    premiumUsed: premiumToday?._sum.count ?? 0,
    premiumQuota: premiumPolicy?.dailyQuota ?? defaultPremium,
    recentSkills: Object.entries(skillCounts)
      .sort(([, left], [, right]) => right.lastUsed.getTime() - left.lastUsed.getTime())
      .slice(0, 5)
      .map(([name, { count, lastUsed }]) => ({
        name: name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        count,
        ago: formatAgo(lastUsed),
      })),
    resetHours: Math.max(1, Math.ceil((nextReset.getTime() - Date.now()) / 3600000)),
    activatedSkillCount: effectiveActivatedCount,
  };
}

export interface OrgUsageStats {
  orgId: string;
  plan: string;
  ordinaryUsed: number;
  ordinaryQuota: number | null;
  premiumUsed: number;
  premiumQuota: number | null;
  recentSkills: Array<{ name: string; count: number; ago: string }>;
  resetHours: number;
  memberCount: number;
  agentCount: number;
  activatedSkillCount: number;
}

export function getTodayISO(): string {
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  return todayStart.toISOString().split("T")[0];
}

/**
 * Returns aggregated dashboard quota and usage metrics with tiered caching.
 * Supports pooled org usage when a team member accesses the dashboard.
 */
export async function getAggregatedDashboardUsage(
  userId: string,
  plan: string,
  todayISO: string,
  orgId?: string | null
): Promise<DashboardUsageStats> {
  // If user belongs to a Team plan with pooled quota, surface the org pool usage
  if (plan === "team" && orgId) {
    const [userStats, orgStats] = await Promise.all([
      getAggregatedUserDashboardUsage(userId, plan, todayISO),
      getAggregatedOrgUsage(orgId, plan, todayISO).catch(() => null),
    ]);

    if (orgStats) {
      return {
        ordinaryUsed: orgStats.ordinaryUsed,
        ordinaryQuota: orgStats.ordinaryQuota,
        premiumUsed: orgStats.premiumUsed,
        premiumQuota: orgStats.premiumQuota,
        recentSkills: userStats.recentSkills.length > 0 ? userStats.recentSkills : orgStats.recentSkills,
        resetHours: orgStats.resetHours,
        activatedSkillCount: userStats.activatedSkillCount,
      };
    }
  }

  return getAggregatedUserDashboardUsage(userId, plan, todayISO);
}

async function getAggregatedUserDashboardUsage(
  userId: string,
  plan: string,
  todayISO: string
): Promise<DashboardUsageStats> {
  const cacheKey = `stats:usage:${userId}:${todayISO}`;

  // 1. L1 Memory Check
  const l1 = getMemoryCache<DashboardUsageStats>(cacheKey);
  if (l1) return l1;

  // 2. L2 Redis Check
  try {
    const redisVal = await redisGet(cacheKey);
    if (redisVal) {
      const parsed = JSON.parse(redisVal) as DashboardUsageStats;
      setMemoryCache(cacheKey, parsed, 60);
      return parsed;
    }
  } catch {
    // Non-fatal, proceed
  }

  // 3. Next.js Tagged Cache
  const cachedFn = unstable_cache(
    async () => computeDashboardUsageDirect(userId, plan, todayISO),
    [cacheKey, plan],
    { tags: [`user-dashboard-stats-${userId}`], revalidate: 180 }
  );

  const stats = await cachedFn();

  setMemoryCache(cacheKey, stats, 60);
  void redisSet(cacheKey, JSON.stringify(stats), 180).catch(() => null);

  return stats;
}

// ─────────────────────────────────────────────────────────────────────────────
// Cross-Organization Rollups & Tenant Cache
// ─────────────────────────────────────────────────────────────────────────────

async function computeOrgUsageDirect(
  orgId: string,
  plan: string,
  todayISO: string
): Promise<OrgUsageStats> {
  const [members, orgAccount] = await Promise.all([
    prisma.orgMembership.findMany({
      where: { orgId },
      select: { userId: true, role: true },
    }).catch(() => []),
    prisma.orgAccount.findUnique({
      where: { id: orgId },
      select: { plan: true },
    }).catch(() => null),
  ]);

  const effectivePlan = orgAccount?.plan ?? plan ?? "team";
  const memberUserIds = members.map((m) => m.userId);
  const agentCount = members.filter((m) => m.role === "agent").length;
  const memberCount = members.length;

  const [
    pooledOrdinary,
    pooledPremium,
    memberOrdinary,
    memberPremium,
    ordinaryPolicy,
    premiumPolicy,
    recentActivations,
    activatedSkillCount,
  ] = await Promise.all([
    prisma.rateLimitUsage.aggregate({
      where: {
        orgId,
        date: todayISO,
        skillAccessLevel: "ordinary",
      },
      _sum: { count: true },
    }).catch(() => ({ _sum: { count: 0 } })),
    effectivePlan === "free"
      ? Promise.resolve({ _sum: { count: 0 } })
      : prisma.rateLimitUsage.aggregate({
          where: {
            orgId,
            date: todayISO,
            skillAccessLevel: "premium",
          },
          _sum: { count: true },
        }).catch(() => ({ _sum: { count: 0 } })),
    memberUserIds.length > 0
      ? prisma.rateLimitUsage.aggregate({
          where: {
            userId: { in: memberUserIds },
            orgId: null,
            date: todayISO,
            skillAccessLevel: "ordinary",
          },
          _sum: { count: true },
        }).catch(() => ({ _sum: { count: 0 } }))
      : Promise.resolve({ _sum: { count: 0 } }),
    memberUserIds.length > 0 && effectivePlan !== "free"
      ? prisma.rateLimitUsage.aggregate({
          where: {
            userId: { in: memberUserIds },
            orgId: null,
            date: todayISO,
            skillAccessLevel: "premium",
          },
          _sum: { count: true },
        }).catch(() => ({ _sum: { count: 0 } }))
      : Promise.resolve({ _sum: { count: 0 } }),
    prisma.rateLimitPolicy.findUnique({
      where: { plan_skillAccessLevel: { plan: effectivePlan, skillAccessLevel: "ordinary" } },
    }).catch(() => null),
    effectivePlan === "free"
      ? Promise.resolve(null)
      : prisma.rateLimitPolicy.findUnique({
          where: { plan_skillAccessLevel: { plan: effectivePlan, skillAccessLevel: "premium" } },
        }).catch(() => null),
    memberUserIds.length > 0
      ? prisma.skillActivation.findMany({
          where: { userId: { in: memberUserIds } },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { skillName: true, createdAt: true },
        }).catch(() => [])
      : Promise.resolve([]),
    memberUserIds.length > 0
      ? prisma.skillActivation.count({ where: { userId: { in: memberUserIds } } }).catch(() => 0)
      : Promise.resolve(0),
  ]);

  const totalOrdinaryUsed = (pooledOrdinary._sum?.count ?? 0) + (memberOrdinary._sum?.count ?? 0);
  const totalPremiumUsed = (pooledPremium._sum?.count ?? 0) + (memberPremium._sum?.count ?? 0);

  const defaultOrdinary = DEFAULT_QUOTAS[effectivePlan as Plan]?.ordinary ?? 2000;
  const defaultPremium = DEFAULT_QUOTAS[effectivePlan as Plan]?.premium ?? 200;

  const skillCounts = recentActivations.reduce<Record<string, { count: number; lastUsed: Date }>>(
    (acc, activation) => {
      if (!acc[activation.skillName]) {
        acc[activation.skillName] = { count: 0, lastUsed: activation.createdAt };
      }
      acc[activation.skillName].count++;
      return acc;
    },
    {}
  );

  const nextReset = new Date();
  nextReset.setUTCDate(nextReset.getUTCDate() + 1);
  nextReset.setUTCHours(0, 0, 0, 0);

  return {
    orgId,
    plan: effectivePlan,
    ordinaryUsed: totalOrdinaryUsed,
    ordinaryQuota: ordinaryPolicy?.dailyQuota ?? defaultOrdinary,
    premiumUsed: totalPremiumUsed,
    premiumQuota: premiumPolicy?.dailyQuota ?? defaultPremium,
    recentSkills: Object.entries(skillCounts)
      .sort(([, left], [, right]) => right.lastUsed.getTime() - left.lastUsed.getTime())
      .slice(0, 5)
      .map(([name, { count, lastUsed }]) => ({
        name: name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        count,
        ago: formatAgo(lastUsed),
      })),
    resetHours: Math.max(1, Math.ceil((nextReset.getTime() - Date.now()) / 3600000)),
    memberCount,
    agentCount,
    activatedSkillCount,
  };
}

/**
 * Returns aggregated cross-organization metrics with dedicated tenant-level cache keys:
 * stats:org-usage:${orgId}:${todayISO}
 *
 * Tiered resolution:
 * 1. Process L1 in-memory cache (<1ms)
 * 2. Distributed L2 Redis cache (<5ms)
 * 3. Next.js tagged cache with tenant tags
 * 4. Parallel DB aggregation across pooled records and member activity
 */
export async function getAggregatedOrgUsage(
  orgId: string,
  plan = "team",
  todayISO?: string
): Promise<OrgUsageStats> {
  const dateKey = todayISO ?? getTodayISO();
  const cacheKey = `stats:org-usage:${orgId}:${dateKey}`;

  // 1. L1 Memory Check
  const l1 = getMemoryCache<OrgUsageStats>(cacheKey);
  if (l1) return l1;

  // 2. L2 Redis Check
  try {
    const redisVal = await redisGet(cacheKey);
    if (redisVal) {
      const parsed = JSON.parse(redisVal) as OrgUsageStats;
      setMemoryCache(cacheKey, parsed, 60);
      return parsed;
    }
  } catch {
    // Non-fatal, proceed
  }

  // 3. Next.js Tagged Cache
  const cachedFn = unstable_cache(
    async () => computeOrgUsageDirect(orgId, plan, dateKey),
    [cacheKey, plan],
    { tags: [`org-dashboard-stats-${orgId}`, `org-usage-${orgId}`], revalidate: 180 }
  );

  const stats = await cachedFn();

  // Populate L1 & L2
  setMemoryCache(cacheKey, stats, 60);
  void redisSet(cacheKey, JSON.stringify(stats), 180).catch(() => null);

  return stats;
}

/**
 * Invalidate dedicated tenant-level org usage cache key & tags
 */
export async function invalidateOrgDashboardStats(orgId: string): Promise<void> {
  const todayISO = getTodayISO();
  const cacheKey = `stats:org-usage:${orgId}:${todayISO}`;

  delMemoryCache(cacheKey);
  await redisDel(cacheKey).catch(() => null);

  safeRevalidateTag(`org-dashboard-stats-${orgId}`);
  safeRevalidateTag(`org-usage-${orgId}`);
}

/**
 * Invalidate dashboard stats cache upon skill activation or quota update,
 * performing write fan-out invalidation to any associated tenant organizations.
 */
export async function invalidateUserDashboardStats(userId: string): Promise<void> {
  const todayISO = getTodayISO();
  const cacheKey = `stats:usage:${userId}:${todayISO}`;

  delMemoryCache(cacheKey);
  await redisDel(cacheKey).catch(() => null);

  safeRevalidateTag(`user-dashboard-stats-${userId}`);

  // Write fan-out invalidation: bust tenant-level cache for all orgs this user belongs to
  try {
    const memberships = await prisma.orgMembership.findMany({
      where: { userId },
      select: { orgId: true },
    }).catch(() => []);

    if (memberships.length > 0) {
      await Promise.allSettled(
        memberships.map((membership) => invalidateOrgDashboardStats(membership.orgId))
      );
    }
  } catch {
    // Non-fatal if fan-out encounters lookup failure
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin Overview Stats Aggregation & Tiered Caching
// ─────────────────────────────────────────────────────────────────────────────

async function computeAdminOverviewDirect(): Promise<AdminOverviewStats> {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  try {
    const [
      registeredUsers,
      subscriptionGroups,
      activationsToday,
      pendingContribCount,
      studioRecordingCount,
      auditEntries,
      registrySkills,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.subscription.groupBy({ by: ["plan"], _count: true }),
      prisma.skillActivation.count({ where: { createdAt: { gte: today } } }),
      prisma.contribution.count({ where: { status: { in: ["pending", "changes_requested"] } } }),
      prisma.skillRecording.count({ where: { status: "pending_review" } }),
      prisma.adminAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, action: true, targetType: true, targetId: true, createdAt: true },
      }),
      getAllSkills().catch(() => []),
    ]);

    return {
      totalUsers: registeredUsers,
      subscriptionsByPlan: subscriptionGroups.map((entry) => ({ plan: entry.plan, count: entry._count })),
      totalActivationsToday: activationsToday,
      pendingContributions: pendingContribCount,
      pendingStudioRecordings: studioRecordingCount,
      recentAudit: auditEntries,
      skillCount: registrySkills.length,
      dataAvailable: true,
    };
  } catch (err) {
    console.error("[aggregated-stats] Error computing admin overview directly:", err);
    return {
      totalUsers: 0,
      subscriptionsByPlan: [],
      totalActivationsToday: 0,
      pendingContributions: 0,
      pendingStudioRecordings: 0,
      recentAudit: [],
      skillCount: 0,
      dataAvailable: false,
    };
  }
}

/**
 * Returns cached platform-wide admin overview metrics with tiered caching (30s L1, 60s L2).
 */
export async function getAdminOverviewStats(): Promise<AdminOverviewStats> {
  const cacheKey = "stats:admin:overview";

  // 1. L1 Memory Cache (30s)
  const mem = getMemoryCache<AdminOverviewStats>(cacheKey);
  if (mem) return mem;

  // 2. L2 Redis Cache (60s)
  try {
    const redisVal = await redisGet(cacheKey);
    if (redisVal) {
      const parsed = JSON.parse(redisVal) as AdminOverviewStats;
      parsed.recentAudit = (parsed.recentAudit || []).map((a) => ({
        ...a,
        createdAt: new Date(a.createdAt),
      }));
      setMemoryCache(cacheKey, parsed, 30);
      return parsed;
    }
  } catch {
    // Non-fatal, proceed
  }

  // 3. Compute directly from database & registry
  const stats = await computeAdminOverviewDirect();

  // Populate caches if successful
  if (stats.dataAvailable) {
    setMemoryCache(cacheKey, stats, 30);
    void redisSet(cacheKey, JSON.stringify(stats), 60).catch(() => null);
  }

  return stats;
}

/**
 * Invalidate cached admin overview metrics
 */
export async function invalidateAdminOverviewStats(): Promise<void> {
  const cacheKey = "stats:admin:overview";
  delMemoryCache(cacheKey);
  await redisDel(cacheKey).catch(() => null);
  safeRevalidateTag("admin-overview-stats");
}

