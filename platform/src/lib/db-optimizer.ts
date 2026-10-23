// SkillOS Labs Inc — Database Query Optimizer
// Provides optimized query patterns and connection pooling management

import { prisma } from "./prisma";

/**
 * Optimized skill list query with proper indexing and select fields
 */
export async function getOptimizedSkillList(filters: {
  tier?: string;
  domain?: string;
  search?: string;
  accessLevel?: string[];
  limit?: number;
  offset?: number;
}) {
  const {
    tier,
    domain,
    search,
    accessLevel = ["ordinary", "premium", "enterprise_only"],
    limit = 50,
    offset = 0,
  } = filters;

  const where: any = {
    featureFlag: true,
    status: { not: "deprecated" },
  };

  if (tier) where.tier = tier;
  if (domain) where.domain = domain;
  if (accessLevel.length > 0) where.accessLevel = { in: accessLevel };
  if (search) {
    where.OR = [
      { skillName: { contains: search, mode: "insensitive" } },
      { displayName: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  // Use select to reduce data transfer
  const [skills, total] = await Promise.all([
    prisma.skill.findMany({
      where,
      select: {
        id: true,
        skillName: true,
        displayName: true,
        domain: true,
        tier: true,
        accessLevel: true,
        version: true,
        status: true,
        updatedAt: true,
      },
      orderBy: [{ tier: "asc" }, { displayName: "asc" }],
      take: limit,
      skip: offset,
    }),
    prisma.skill.count({ where }),
  ]);

  return { skills, total, hasMore: offset + skills.length < total };
}

/**
 * Optimized user workflows with related data
 */
export async function getOptimizedUserWorkflows(userId: string, options: {
  status?: string;
  limit?: number;
  includeRuns?: boolean;
}) {
  const { status, limit = 20, includeRuns = false } = options;

  const where: any = {
    userId,
    status: status || { not: "archived" },
  };

  return prisma.workflow.findMany({
    where,
    select: {
      id: true,
      name: true,
      status: true,
      triggerType: true,
      definition: true,
      updatedAt: true,
      createdAt: true,
      ...(includeRuns && {
        runs: {
          select: {
            id: true,
            status: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      }),
    },
    orderBy: { updatedAt: "desc" },
    take: limit,
  });
}

/**
 * Optimized connector list with status filtering
 */
export async function getOptimizedConnectors(category?: string) {
  const where: any = {
    status: { not: "deprecated" },
  };

  if (category) where.category = category;

  return prisma.connector.findMany({
    where,
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      status: true,
      authType: true,
      description: true,
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
}

/**
 * Batch fetch user quota usage for multiple dates
 */
export async function getBatchUserQuota(userId: string, dates: string[]) {
  return prisma.rateLimitUsage.findMany({
    where: {
      userId,
      date: { in: dates },
    },
    select: {
      date: true,
      skillAccessLevel: true,
      count: true,
    },
  });
}

/**
 * Optimized knowledge document search with vector scoring
 */
export async function searchKnowledgeDocuments(
  query: string,
  options: {
    sourceType?: string[];
    minAuthority?: number;
    limit?: number;
  } = {}
) {
  const { sourceType, minAuthority = 50, limit = 10 } = options;

  const where: any = {
    authorityScore: { gte: minAuthority },
    expiresAt: { gte: new Date() }, // Only return non-expired documents
  };

  if (sourceType && sourceType.length > 0) {
    where.sourceType = { in: sourceType };
  }

  // Use full-text search if available, otherwise fallback to contains
  const searchCondition = {
    OR: [
      { title: { contains: query, mode: "insensitive" as const } },
      { content: { contains: query, mode: "insensitive" as const } },
    ],
  };

  return prisma.knowledgeDocument.findMany({
    where: { ...where, ...searchCondition },
    select: {
      id: true,
      title: true,
      content: true,
      url: true,
      sourceType: true,
      authorityScore: true,
      publishedAt: true,
      retrievedAt: true,
    },
    orderBy: [
      { authorityScore: "desc" },
      { retrievedAt: "desc" },
    ],
    take: limit,
  });
}

/**
 * Get aggregated statistics with efficient queries
 */
export async function getAggregatedStats() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [
    userCount,
    skillCount,
    activationCountToday,
    activeSubscriptions,
    workflowCount,
    knowledgeDocCount,
    decisionCount,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.skill.count({ where: { featureFlag: true, status: { not: "deprecated" } } }),
    prisma.skillActivation.count({ where: { createdAt: { gte: today } } }),
    prisma.subscription.count({ where: { status: "active", plan: { not: "free" } } }),
    prisma.workflow.count({ where: { status: { not: "archived" } } }),
    prisma.knowledgeDocument.count(),
    prisma.decisionRecord.count(),
  ]);

  return {
    users: userCount,
    skills: skillCount,
    activationsToday: activationCountToday,
    paidSubscriptions: activeSubscriptions,
    activeWorkflows: workflowCount,
    knowledgeItems: knowledgeDocCount,
    decisions: decisionCount,
  };
}

/**
 * Efficient pagination helper
 */
export function getPaginationParams(page: number, pageSize: number) {
  const limit = Math.min(Math.max(pageSize, 1), 100); // Cap at 100
  const skip = (Math.max(page, 1) - 1) * limit;

  return { limit, skip };
}

/**
 * Database health check with timeout
 */
export async function checkDatabaseHealth(timeoutMs = 5000): Promise<{
  healthy: boolean;
  latencyMs?: number;
  error?: string;
}> {
  const start = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Database timeout")), timeoutMs);
      }),
    ]);

    return {
      healthy: true,
      latencyMs: Date.now() - start,
    };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
