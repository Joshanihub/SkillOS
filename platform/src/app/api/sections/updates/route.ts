import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { countMarketplaceUpdateEvents, getMarketplaceUpdateSnapshot, type SectionUpdate } from '@/lib/section-updates';
import { deduplicateUpdateEvents, getSectionViewKey, getUpdateEventSections } from '@/lib/updates-query-policy';
import { getMarketplaceUpdateHref } from '@/lib/marketplace-update-links';

/**
 * GET /api/sections/updates?section=marketplace&limit=3
 * Returns actual updates/changes for a specific section, not just changelog entries.
 * This is the API that UpdatesTooltip should use to show real section updates.
 */
export async function GET(request: NextRequest) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const searchParams = request.nextUrl.searchParams;
  const section = searchParams.get('section');
  const rawLimit = searchParams.get('limit');
  const parsedLimit = rawLimit === null ? 5 : /^\d+$/.test(rawLimit) ? Number.parseInt(rawLimit, 10) : Number.NaN;
  const limit = Number.isInteger(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 10
    ? parsedLimit
    : null;

  if (!section) {
    return NextResponse.json({ error: 'Missing section parameter' }, { status: 400 });
  }
  if (limit === null) {
    return NextResponse.json({ error: 'Limit must be an integer from 1 to 10.' }, { status: 400 });
  }

  try {
    let updates: SectionUpdate[] = [];
    const now = new Date();
    const eventSections = getUpdateEventSections(section);
    const eventWhere = {
      audience: 'USER' as const,
      section: eventSections.length > 1 ? { in: eventSections } : eventSections[0],
      publishedAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    };
    const [updateEvents, updateEventCount] = await Promise.all([prisma.updateEvent.findMany({
      where: eventWhere,
      orderBy: { publishedAt: 'desc' },
      take: limit,
      select: {
        id: true,
        itemType: true,
        title: true,
        summary: true,
        itemRef: true,
        href: true,
        publishedAt: true,
        userStates: {
          where: { userId: session.user.id },
          select: { readAt: true },
          take: 1,
        },
      },
    }), section === 'marketplace'
      ? countMarketplaceUpdateEvents(now)
      : prisma.updateEvent.count({ where: eventWhere })]);
    const eventUpdates: SectionUpdate[] = updateEvents.flatMap((event) => event.publishedAt ? [{
      id: `event:${event.id}`,
      itemType: event.itemType,
      title: event.title,
      description: event.summary,
      createdAt: event.publishedAt,
      readAt: event.userStates[0]?.readAt ?? null,
      itemRef: event.itemRef,
      ...(event.href ? { link: event.href } : {}),
    }] : []);

    if (section === 'marketplace') {
      const snapshot = await getMarketplaceUpdateSnapshot(session.user.id, limit);
      const entries = [...snapshot.entries, ...deduplicateUpdateEvents(eventUpdates)]
        .sort((first, second) => second.createdAt.getTime() - first.createdAt.getTime())
        .slice(0, limit)
        .map((update) => ({
          id: update.id,
          title: update.title,
          description: update.description.length > 200
            ? `${update.description.substring(0, 200)}...`
            : update.description,
          link: update.link,
          date: update.createdAt.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }),
          ...(update.readAt !== undefined ? { isRead: update.readAt !== null } : {}),
      }));

      return NextResponse.json({
        entries,
        section,
        count: snapshot.count + updateEventCount,
        hasMore: snapshot.count + updateEventCount > entries.length,
      });
    }

    // Get user's last viewed timestamp for this section
    const sectionView = await prisma.userSectionView.findUnique({
      where: {
        userId_section: {
          userId: session.user.id,
          section: getSectionViewKey(section),
        },
      },
    });

    const lastViewed = sectionView?.lastViewedAt;

    switch (section) {
      case 'marketplace-skills':
      case 'skills': {
        const skills = await prisma.skill.findMany({
          where: {
            featureFlag: true,
            ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          select: {
            id: true,
            skillName: true,
            displayName: true,
            domain: true,
            createdAt: true,
          },
        });

        updates = skills.map(skill => ({
          id: skill.id,
          title: `New Skill: ${skill.displayName}`,
          description: `A new ${skill.domain} skill has been added to the marketplace.`,
          createdAt: skill.createdAt,
          link: getMarketplaceUpdateHref('skill', skill.skillName),
        }));
        break;
      }

      case 'marketplace-connectors':
      case 'connectors': {
        const connectors = await prisma.connector.findMany({
          where: {
            status: 'active',
            ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          select: {
            id: true,
            slug: true,
            name: true,
            description: true,
            createdAt: true,
          },
        });

        updates = connectors.map(connector => ({
          id: connector.id,
          title: `New Connector: ${connector.name}`,
          description: connector.description || 'A new connector has been added to the marketplace.',
          createdAt: connector.createdAt,
          link: getMarketplaceUpdateHref('connector', connector.slug),
        }));
        break;
      }

      case 'marketplace-workflows':
      case 'workflows': {
        const workflows = await prisma.workflowTemplate.findMany({
          where: {
            archived: false,
            ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
          select: {
            id: true,
            name: true,
            description: true,
            createdAt: true,
          },
        });

        updates = workflows.map(workflow => ({
          id: workflow.id,
          title: `New Workflow: ${workflow.name}`,
          description: workflow.description || 'A new workflow template has been added.',
          createdAt: workflow.createdAt,
          link: getMarketplaceUpdateHref('workflow', workflow.id),
        }));
        break;
      }

      case 'changelog': {
        const entries = await prisma.changelogEntry.findMany({
          where: {
            visibility: 'PUBLIC',
            ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}),
          },
          orderBy: { releaseDate: 'desc' },
          take: limit,
        });

        updates = entries.map(entry => ({
          id: entry.id,
          title: entry.title,
          description: entry.description,
          createdAt: entry.createdAt,
          link: '/changelog',
        }));
        break;
      }

      default: {
        // For other sections, fall back to changelog entries that affect this section
        const entries = await prisma.changelogEntry.findMany({
          where: {
            visibility: 'PUBLIC',
            affectedSections: { has: section },
            ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}),
          },
          orderBy: { releaseDate: 'desc' },
          take: limit,
        });

        updates = entries.map(entry => ({
          id: entry.id,
          title: entry.title,
          description: entry.description,
          createdAt: entry.createdAt,
          link: '/changelog',
        }));
      }
    }

    const eventItemRefs = new Set(eventUpdates.map((event) => event.itemRef).filter((id): id is string => Boolean(id)));
    updates = [...updates.filter((update) => !eventItemRefs.has(update.id)), ...eventUpdates]
      .sort((first, second) => second.createdAt.getTime() - first.createdAt.getTime())
      .slice(0, limit);

    // Transform to the expected format
    const formattedUpdates = updates.map(update => ({
      id: update.id,
      title: update.title,
      description: update.description.length > 200
        ? update.description.substring(0, 200) + '...'
        : update.description,
      link: update.link,
      date: new Date(update.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      ...(update.readAt !== undefined ? { isRead: update.readAt !== null } : {}),
    }));

    return NextResponse.json({
      entries: formattedUpdates,
      section,
      count: formattedUpdates.length,
      hasMore: updates.length === limit,
    });
  } catch (error) {
    console.error('Failed to fetch section updates:', error);
    return NextResponse.json(
      { error: 'Failed to fetch updates' },
      { status: 500 }
    );
  }
}
