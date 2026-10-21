import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { redisGet, redisSet } from '@/lib/redis-client';
import { createUpdatesEtag, ifNoneMatchMatches } from '@/lib/updates-etag';
import { getMarketplaceUpdateSnapshot } from '@/lib/section-updates';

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

  // v2 aligns the marketplace badge with the modal's aggregate marketplace view.
  const cacheKey = `new-content:v2:${userId}`;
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

  const [
    newSkillsCount,
    newConnectorsCount,
    newMcpServersCount,
    newWorkflowsCount,
    newChangelogCount,
    marketplaceUpdates,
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
    prisma.changelogEntry.count({
      where: {
        visibility: 'PUBLIC',
        ...(lastViewedChangelog ? { createdAt: { gt: lastViewedChangelog } } : {}),
      },
    }),
    getMarketplaceUpdateSnapshot(userId, 1),
  ]);

  const newContent = {
    marketplace: {
      ...marketplaceUpdates.counts,
      total: marketplaceUpdates.count,
    },
    skills: newSkillsCount,
    connectors: newConnectorsCount,
    mcpServers: newMcpServersCount,
    workflows: newWorkflowsCount,
    changelog: newChangelogCount,
    knowledge: 0, // Placeholder as before
    admin: 0, // Placeholder as before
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
