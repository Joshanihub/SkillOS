import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { redisGet, redisSet } from '@/lib/redis-client';
import { createUpdatesEtag, ifNoneMatchMatches } from '@/lib/updates-etag';
import { countMarketplaceUpdateEvents, countPublicMarketplaceSkillUpdates, getMarketplaceUpdateSnapshot } from '@/lib/section-updates';
import { isUpdatesV2Enabled } from '@/lib/updates-v2';
import { CATALOG_NEW_WINDOW_MS, getCatalogEffectiveFloor } from '@/lib/new-badge-pure';

function privateUpdatesResponse(request: Request, userId: string, body: unknown): NextResponse {
  const etag = createUpdatesEtag(userId, body);
  const headers = {
    ETag: etag,
    'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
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
 *
 * V1: An item is "new" if its createdAt > user's lastViewedAt for that section.
 *     Bug: when lastViewedAt is null, the WHERE clause is omitted → ALL items counted as new.
 * V2 (FEATURE_UPDATES_V2=true): An item is "new" if:
 *     • firstPublishedAt > max(baselineAt, lastViewedAt)  (the user's floor timestamp), AND
 *     • within the last 14 days.
 *     New accounts and users who've never visited a section see only items published
 *     after their account creation date (baselineAt), capped by 14 days.
 *
 * Returns count aggregates and section views. The private response is cached
 * briefly per user when Redis is available.
 */
export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userId = session.user.id;

  // v3 includes unread event-backed announcements in section badge counts.
  const cacheKey = `new-content:v5:${userId}`;
  const cached = await redisGet(cacheKey);
  if (cached) {
    try {
      const parsedData = JSON.parse(cached);
      return privateUpdatesResponse(request, userId, parsedData);
    } catch {
      // Invalid cached data, proceed to refresh
    }
  }

  // Fetch all user's section views and (under V2) the user's baselineAt floor.
  const [sectionViews, userRows] = await Promise.all([
    prisma.userSectionView.findMany({
      where: { userId },
      select: { section: true, lastViewedAt: true },
    }),
    isUpdatesV2Enabled()
      ? prisma.$queryRaw<{ baselineAt: Date | null; createdAt: Date }[]>`
          SELECT "baselineAt", "createdAt" FROM "User" WHERE id = ${userId} LIMIT 1
        `.catch(() => [])
      : Promise.resolve([]),
  ]);

  const userRow = userRows[0];
  // baselineAt: the floor for V2 counting. Falls back to user.createdAt, or null.
  const baselineAt: Date | null = userRow?.baselineAt ?? userRow?.createdAt ?? null;

  const viewMap = new Map(sectionViews.map((v) => [v.section, v.lastViewedAt]));

  // Helper to get the effective "new since" floor for a catalog section.
  // Both card badges (SkillCard) and nav counts call getCatalogEffectiveFloor,
  // ensuring the count in the sidebar always equals the number of badges on the page.
  const getLastViewed = (section: string): Date | null => {
    return viewMap.get(section) ?? null;
  };

  const effectiveFloor = (section: string): Date | null => {
    const cursor = getLastViewed(section);
    if (!isUpdatesV2Enabled()) return cursor; // V1: return null when no cursor
    return getCatalogEffectiveFloor({ lastViewedAt: cursor, baselineAt });
  };

  // Use COUNT queries with WHERE clauses instead of fetching full records.
  const lastViewedSkills = effectiveFloor('skills');
  const lastViewedConnectors = effectiveFloor('connectors');
  const lastViewedMcpServers = effectiveFloor('mcp-servers');
  const lastViewedWorkflows = effectiveFloor('workflows');
  const lastViewedChangelog = getLastViewed('changelog'); // changelog uses cursor-only (no age gate)
  const lastViewedKnowledge = getLastViewed('knowledge');
  const lastViewedAdmin = getLastViewed('admin');
  const now = new Date();
  const isAdmin = session.user.role === 'admin' || session.user.role === 'platform_owner';
  const adminAudiences = session.user.role === 'platform_owner' ? ['ADMIN', 'OWNER'] as const : ['ADMIN'] as const;

  const effectiveChangelogFloor = isUpdatesV2Enabled()
    ? (lastViewedChangelog ?? baselineAt ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000))
    : lastViewedChangelog;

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
    countPublicMarketplaceSkillUpdates(lastViewedSkills),
    prisma.connector.count({
      where: {
        status: 'active',
        // V1: omit filter when null (bug). V2: effectiveFloor always provides a date.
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
        AND (${effectiveChangelogFloor}::timestamp IS NULL OR entry."createdAt" > ${effectiveChangelogFloor})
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
    getMarketplaceUpdateSnapshot(userId, 1, isUpdatesV2Enabled() ? getCatalogEffectiveFloor({ lastViewedAt: getLastViewed('marketplace'), baselineAt }) : undefined),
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
