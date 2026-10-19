import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { mergeMarketplaceUpdates, type SectionUpdate } from '@/lib/section-updates';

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

    // Get user's last viewed timestamp for this section
    const sectionView = await prisma.userSectionView.findUnique({
      where: {
        userId_section: {
          userId: session.user.id,
          section,
        },
      },
    });

    const lastViewed = sectionView?.lastViewedAt;

    switch (section) {
      case 'marketplace': {
        const [skills, connectors, workflows] = await Promise.all([
          prisma.skill.findMany({
            where: { featureFlag: true, ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}) },
            orderBy: { createdAt: 'desc' },
            take: limit,
            select: { id: true, displayName: true, domain: true, createdAt: true },
          }),
          prisma.connector.findMany({
            where: { status: 'active', ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}) },
            orderBy: { createdAt: 'desc' },
            take: limit,
            select: { id: true, name: true, description: true, createdAt: true },
          }),
          prisma.workflowTemplate.findMany({
            where: { archived: false, ...(lastViewed ? { createdAt: { gt: lastViewed } } : {}) },
            orderBy: { createdAt: 'desc' },
            take: limit,
            select: { id: true, name: true, description: true, createdAt: true },
          }),
        ]);
        updates = mergeMarketplaceUpdates([
          skills.map((skill) => ({
            id: `skill:${skill.id}`,
            title: `New Skill: ${skill.displayName}`,
            description: `A new ${skill.domain} skill has been added to the marketplace.`,
            createdAt: skill.createdAt,
            link: `/marketplace/skills/${skill.id}`,
          })),
          connectors.map((connector) => ({
            id: `connector:${connector.id}`,
            title: `New Connector: ${connector.name}`,
            description: connector.description || 'A new connector has been added to the marketplace.',
            createdAt: connector.createdAt,
            link: `/marketplace/connectors/${connector.id}`,
          })),
          workflows.map((workflow) => ({
            id: `workflow:${workflow.id}`,
            title: `New Workflow: ${workflow.name}`,
            description: workflow.description || 'A new workflow template has been added.',
            createdAt: workflow.createdAt,
            link: `/marketplace/workflows/${workflow.id}`,
          })),
        ], limit);
        break;
      }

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
          link: `/marketplace/skills/${skill.id}`,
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
          link: `/marketplace/connectors/${connector.id}`,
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
          link: `/marketplace/workflows/${workflow.id}`,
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
