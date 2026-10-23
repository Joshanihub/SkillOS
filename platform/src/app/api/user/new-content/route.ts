import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { redisGet, redisSet } from '@/lib/redis-client';
import { createUpdatesEtag, ifNoneMatchMatches } from '@/lib/updates-etag';
import { countMarketplaceUpdateEvents, getMarketplaceUpdateSnapshot } from '@/lib/section-updates';

function privateUpdatesResponse(request: Request, userId: string, body: unknown): NextResponse {
  const etag = createUpdatesEtag(userId, body);
  const headers = {
    ETag: etag,
    'Cache-Control': 'private, max-age=30, stale-while-revalidate=60',
    Vary: 'Cookie',
  };
  if (ifNoneMatchMatches(request.headers.get('if-none-match'), etag)) {
    return new NextResponse(null, { status: 304, headers });
  }
  return NextResponse.json(body, { headers });
}

/**
 * GET /api/user/new-content
 * Returns counts of new items across all platform sections.
 * An item is "new" if its createdAt > user's lastViewedAt for that section.
 * 
 * Returns count aggregates and section views rather than full record sets. The
 * private response is cached briefly per user when Redis is available.
 */
export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userId = session.user.id;

  // v3 includes unread event-backed announcements in section badge counts.
  const cacheKey = `new-content:v4:${userId}`;
  const cached = await redisGet(cacheKey);
  if (cached) {
    try {
      const parsedData = JSON.parse(cached);
      return privateUpdatesResponse(request, userId, parsedData);
    } catch {
      // Invalid cached data, proceed to refresh
    }
  }

  // Fetch all user's section views
  const sectionViews = await prisma.userSectionView.findMany({
    where: { userId },
    select: {
      section: true,
      lastViewedAt: true,
    },
  });

  const viewMap = new Map(
    sectionViews.map((v) => [v.section, v.lastViewedAt])
  );

  // Helper to get lastViewedAt for a section
  const getLastViewed = (section: string): Date | null => {
    return viewMap.get(section) ?? null;
  };

  // Use COUNT queries with WHERE clauses instead of fetching full records.
  // When lastViewed is null (never visited section), count ALL matching items as new.
  const lastViewedSkills = getLastViewed('skills');
  const lastViewedConnectors = getLastViewed('connectors');
  const lastViewedMcpServers = getLastViewed('mcp-servers');
  const lastViewedWorkflows = getLastViewed('workflows');
  const lastViewedChangelog = getLastViewed('changelog');
  const lastViewedKnowledge = getLastViewed('knowledge');
  const lastViewedAdmin = getLastViewed('admin');
  const now = new Date();
  const isAdmin = session.user.role === 'admin' || session.user.role === 'platform_owner';
  const adminAudiences = session.user.role === 'platform_owner' ? ['ADMIN', 'OWNER'] as const : ['ADMIN'] as const;

  const [
    newSkillsCount,
    newConnectorsCount,
    newMcpServersCount,
    newWorkflowsCount,
    newChangelogCount,
    unreadUpdateEvents,
    marketplaceUpdates,
    marketplaceUnreadUpdateCount,
    newKnowledgeCount,
    unreadAdminUpdateCount,
  ] = await Promise.all([
    prisma.skill.count({
      where: {
        featureFlag: true,
        ...(lastViewedSkills ? { createdAt: { gt: lastViewedSkills } } : {}),
      },
    }),
    prisma.connector.count({
      where: {
        status: 'active',
        ...(lastViewedConnectors ? { createdAt: { gt: lastViewedConnectors } } : {}),
      },
    }),
    prisma.mcpServerListing.count({
      where: {
        status: 'approved',
        ...(lastViewedMcpServers ? { createdAt: { gt: lastViewedMcpServers } } : {}),
      },
    }),
    prisma.workflowTemplate.count({
      where: {
        archived: false,
        ...(lastViewedWorkflows ? { createdAt: { gt: lastViewedWorkflows } } : {}),
      },
    }),
    prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count
      FROM "ChangelogEntry" AS entry
      WHERE entry.visibility = 'PUBLIC'::"ChangelogVisibility"
        AND (${lastViewedChangelog}::timestamp IS NULL OR entry."createdAt" > ${lastViewedChangelog})
        AND NOT EXISTS (
          SELECT 1
          FROM update_events AS event
          WHERE event."itemType" = 'changelog'
            AND event."itemRef" = entry.id
            AND event."audience" = 'USER'::"UpdateAudience"
        )
    `.then((rows) => rows[0]?.count ?? 0),
    prisma.updateEvent.groupBy({
      by: ['section'],
      where: {
        audience: 'USER',
        publishedAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        userStates: { none: { userId, readAt: { not: null } } },
      },
      _count: { _all: true },
    }),
    getMarketplaceUpdateSnapshot(userId, 1),
    countMarketplaceUpdateEvents(now, userId),
    prisma.knowledgeDocument.count({
      where: {
        ...(lastViewedKnowledge ? { retrievedAt: { gt: lastViewedKnowledge } } : {}),
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
    isAdmin
      ? prisma.updateEvent.count({
          where: {
            audience: { in: [...adminAudiences] },
            section: 'admin',
            publishedAt: { lte: now },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            userStates: { none: { userId, readAt: { not: null } } },
          },
        })
      : Promise.resolve(0),
  ]);

  const eventCountBySection = new Map(unreadUpdateEvents.map((group) => [group.section, group._count._all]));
  const eventSkillCount = eventCountBySection.get('skills') ?? 0;
  const eventConnectorCount = eventCountBySection.get('connectors') ?? 0;
  const eventWorkflowCount = eventCountBySection.get('workflows') ?? 0;

  const newContent = {
    marketplace: {
      skills: marketplaceUpdates.counts.skills + eventSkillCount,
      connectors: marketplaceUpdates.counts.connectors + eventConnectorCount,
      workflows: marketplaceUpdates.counts.workflows + eventWorkflowCount,
      total: marketplaceUpdates.count + marketplaceUnreadUpdateCount,
    },
    skills: newSkillsCount + eventSkillCount,
    connectors: newConnectorsCount + eventConnectorCount,
    mcpServers: newMcpServersCount + (eventCountBySection.get('mcp-servers') ?? 0),
    workflows: newWorkflowsCount + eventWorkflowCount,
    changelog: newChangelogCount + (eventCountBySection.get('changelog') ?? 0),
    knowledge: newKnowledgeCount,
    admin: unreadAdminUpdateCount,
  };

  // Optimization (Batch 1 Fix 4): Include sectionViews in response to eliminate N+1 badge fetches.
  const response = {
    newContent,
    sectionViews: sectionViews.map(v => ({
      section: v.section,
      lastViewedAt: v.lastViewedAt.toISOString(),
    })),
  };

  // Cache the response for 60 seconds
  await redisSet(cacheKey, JSON.stringify(response), 60);

  return privateUpdatesResponse(request, userId, response);
}
