import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { markSectionViewed } from '@/lib/new-badge';
import { redisDel } from '@/lib/redis-client';
import { getSectionsToMarkRead } from '@/lib/updates-query-policy';
import { markUpdateEventsRead } from '@/lib/update-event-state';

/**
 * GET /api/user/section-views
 * Returns all section views for the authenticated user.
 */
export async function GET(request: NextRequest) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sectionViews = await prisma.userSectionView.findMany({
    where: {
      userId: session.user.id,
    },
    select: {
      section: true,
      lastViewedAt: true,
    },
  });

  return NextResponse.json({
    sectionViews: sectionViews.map((view) => ({
      section: view.section,
      lastViewedAt: view.lastViewedAt.toISOString(),
    })),
  });
}

/**
 * POST /api/user/section-views
 * Marks a section as viewed by the authenticated user.
 * Body: { section: string }
 */
export async function POST(request: NextRequest) {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { section?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  const { section } = body;

  if (!section || typeof section !== 'string') {
    return NextResponse.json(
      { error: 'Missing or invalid "section" field' },
      { status: 400 }
    );
  }

  // Validate section name against allowed values
  const allowedSections = [
    'marketplace',
    'skills',
    'connectors',
    'docs',
    'changelog',
    'admin',
    'workflows',
    'billing',
    'providers',
    'knowledge',
    'studio',
    'support',
  ];

  if (!allowedSections.includes(section)) {
    return NextResponse.json(
      { error: `Invalid section. Allowed: ${allowedSections.join(', ')}` },
      { status: 400 }
    );
  }

  const sectionsToMark = getSectionsToMarkRead(section);
  const readAt = new Date();
  await prisma.$transaction(async (transaction) => {
    await Promise.all(sectionsToMark.map((sectionToMark) =>
      markSectionViewed(session.user.id, sectionToMark, transaction)
    ));
    await markUpdateEventsRead(transaction, session.user.id, sectionsToMark, readAt);
  });

  // Invalidate the new-content cache so counts refresh immediately
  await Promise.all([
    redisDel(`new-content:v5:${session.user.id}`),
    redisDel(`new-content:v4:${session.user.id}`),
  ]);

  const updatedView = await prisma.userSectionView.findUnique({
    where: {
      userId_section: {
        userId: session.user.id,
        section,
      },
    },
  });

  return NextResponse.json({
    success: true,
    section,
    markedSections: sectionsToMark,
    lastViewedAt: updatedView?.lastViewedAt.toISOString(),
  });
}
