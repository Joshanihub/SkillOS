import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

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
  const limit = Math.min(parseInt(searchParams.get('limit') || '5', 10), 10);

  if (!section) {
    return NextResponse.json({ error: 'Missing section parameter' }, { status: 400 });
  }

  try {
    let updates: Array<{
      id: string;
      title: string;
      description: string;
      createdAt: Date;
      link?: string;
    }> = [];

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
      case 'marketplace':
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
