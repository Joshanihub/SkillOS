/**
 * GET /api/evidence/export
 * 
 * Export signed outcome assertions. JSON includes all signed fields and keys;
 * a key supplied in this export still needs to be pinned through a trusted channel.
 * 
 * Authentication: Required
 * Authorization: User must own the passport
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { exportReceipts } from '@/lib/agent-passport/evidence';

export async function GET(request: NextRequest) {
  try {
    // Authenticate
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url);
    const jti = searchParams.get('jti');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const format = searchParams.get('format') || 'json'; // 'json' or 'csv'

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
    const isAdmin = session.user.role === 'platform_owner';

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'Access denied', code: 'ACCESS_DENIED' },
        { status: 403 }
      );
    }

    // Export receipts
    const exportData = await exportReceipts(
      jti,
      startDate ? new Date(startDate) : undefined,
      endDate ? new Date(endDate) : undefined
    );

    if (format === 'csv') {
      // Convert to CSV
      const csvRows = [
        // Header
        'Receipt ID,Decision ID,Capability,Resource,Outcome,Started At,Completed At,Duration (ms),Cost,Signature',
      ];

      for (const receipt of exportData.receipts) {
        csvRows.push([
          receipt.receiptId,
          receipt.decisionId,
          receipt.capability,
          receipt.resource,
          receipt.outcome,
          receipt.startedAt,
          receipt.completedAt,
          receipt.durationMs?.toString() || '',
          receipt.cost ? `${receipt.cost.amount} ${receipt.cost.currency}` : '',
          receipt.signature.slice(0, 16) + '...',
        ].join(','));
      }

      const csv = csvRows.join('\n');

      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="receipts_${jti}_${Date.now()}.csv"`,
        },
      });
    }

    // JSON format
    return NextResponse.json(exportData);

  } catch (error) {
    console.error('[evidence-export] Export error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
