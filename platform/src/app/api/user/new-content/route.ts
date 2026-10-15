import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/**
 * GET /api/user/new-content
 * Returns counts of new items across all platform sections.
 * An item is "new" if its createdAt > user's lastViewedAt for that section.
 */
export async function GET() {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userId = session.user.id;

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

  // Query all content types with their creation dates
  const [
    skills,
    connectors,
    mcpServers,
    workflowTemplates,
    changelogEntries,
    knowledgeArticles,
    adminAnnouncements,
  ] = await Promise.all([
    prisma.skill.findMany({
      where: { featureFlag: true },
      select: { id: true, createdAt: true },
    }),
    prisma.connector.findMany({
      where: { status: 'active' },
      select: { id: true, createdAt: true },
    }),
    prisma.mcpServerListing.findMany({
      where: { status: 'approved' },
      select: { id: true, createdAt: true },
    }),
    prisma.workflowTemplate.findMany({
      where: { archived: false },
      select: { id: true, createdAt: true },
    }),
    prisma.changelogEntry.findMany({
      where: { visibility: 'PUBLIC' },
      select: { id: true, createdAt: true },
    }),
    // Placeholder for knowledge articles
    Promise.resolve([]),
    // Placeholder for admin announcements
    Promise.resolve([]),
  ]);

  // Count new items per section
  const countNewItems = (items: { createdAt: Date }[], section: string) => {
    const lastViewed = getLastViewed(section);
    if (!lastViewed) return items.length; // Never viewed = all new
    return items.filter((item) => item.createdAt > lastViewed).length;
  };

  const newContent = {
    marketplace: {
      skills: countNewItems(skills, 'skills'),
      connectors: countNewItems(connectors, 'connectors'),
      workflows: countNewItems(workflowTemplates, 'workflows'),
      total: 0, // Will calculate
    },
    skills: countNewItems(skills, 'skills'),
    connectors: countNewItems(connectors, 'connectors'),
    mcpServers: countNewItems(mcpServers, 'mcp-servers'),
    workflows: countNewItems(workflowTemplates, 'workflows'),
    changelog: countNewItems(changelogEntries, 'changelog'),
    knowledge: countNewItems(knowledgeArticles, 'knowledge'),
    admin: countNewItems(adminAnnouncements, 'admin'),
  };

  // Calculate marketplace total
  newContent.marketplace.total =
    newContent.marketplace.skills +
    newContent.marketplace.connectors +
    newContent.marketplace.workflows;

  return NextResponse.json({ newContent });
}
