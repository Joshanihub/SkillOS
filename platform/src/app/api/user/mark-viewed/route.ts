import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { markSectionViewed } from '@/lib/new-badge';
import { prisma } from '@/lib/prisma';
import { redisDel } from '@/lib/redis-client';
import { getSectionsToMarkRead } from '@/lib/updates-query-policy';

/**
 * POST /api/user/mark-viewed
 * Marks a section as viewed by the authenticated user.
 * Body: { section: string }
 * 
 * This is the endpoint called by UpdatesTooltip "Mark as read" button.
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
    'marketplace-skills',
    'marketplace-connectors',
    'marketplace-workflows',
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

  // Mark all sections as viewed
  await Promise.all(
    sectionsToMark.map((sec) =>
      markSectionViewed(session.user.id, sec, prisma)
    )
  );
  await redisDel(`new-content:v1:${session.user.id}`);

  return NextResponse.json({
    success: true,
    section,
    markedSections: sectionsToMark,
    markedAt: new Date().toISOString(),
  });
}
