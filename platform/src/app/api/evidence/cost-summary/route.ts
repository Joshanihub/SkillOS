/**
 * GET /api/evidence/cost-summary
 * 
 * Get cost summary for a passport's receipts
 * 
 * Authentication: Required
 * Authorization: User must own the passport
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { calculateCostSummary } from '@/lib/agent-passport/evidence';

export async function GET(request: NextRequest) {
  try {
    // Authenticate
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const jti = searchParams.get('jti');
    const currency = searchParams.get('currency') || 'USD';

    if (!jti) {
      return NextResponse.json(
        { error: 'Passport JTI required', code: 'MISSING_PARAMETER' },
        { status: 400 }
      );
    }

    // Verify user owns the passport
    const passport = await prisma.agentPassport.findUnique({
      where: { jti },
      select: { issuer: true, subject: true },
    });

    if (!passport) {
      return NextResponse.json(
        { error: 'Passport not found', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    // Check authorization
    const isOwner = passport.issuer === session.user.id || passport.subject === session.user.id;
    const isAdmin = session.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'Access denied', code: 'ACCESS_DENIED' },
        { status: 403 }
      );
    }

    // Calculate cost summary
    const summary = await calculateCostSummary(jti, currency);

    return NextResponse.json(summary);

  } catch (error) {
    console.error('[evidence-cost-summary] Summary error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
