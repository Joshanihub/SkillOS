/**
 * GET /api/evidence/list
 * 
 * List evidence receipts with filtering
 * 
 * Authentication: Required
 * Authorization: User can see their own receipts, admin can see all
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';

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
    const outcome = searchParams.get('outcome');
    const capability = searchParams.get('capability');
    const provider = searchParams.get('provider');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100);
    const offset = parseInt(searchParams.get('offset') || '0');

    // Build where clause
    const where: any = {};

    // Non-admin users can only see their own receipts
    if (session.user.role !== 'admin') {
      where.passport = {
        OR: [
          { issuer: session.user.id },
          { subject: session.user.id },
        ],
      };
    }

    if (jti) {
      where.passport = { ...where.passport, jti };
    }

    if (outcome) {
      where.outcome = outcome;
    }

    if (capability) {
      where.capability = capability;
    }

    if (provider) {
      where.modelProvider = provider;
    }

    // Get receipts
    const [receipts, total] = await Promise.all([
      prisma.evidenceReceipt.findMany({
        where,
        include: {
          passport: {
            select: {
              jti: true,
              purpose: true,
              agent: {
                select: {
                  agentId: true,
                  name: true,
                  platform: true,
                },
              },
            },
          },
          decision: {
            select: {
              capability: true,
              resource: true,
            },
          },
        },
        orderBy: { startedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.evidenceReceipt.count({ where }),
    ]);

    return NextResponse.json({
      receipts: receipts.map(r => ({
        id: r.id,
        receiptId: r.receiptId,
        decisionId: r.decisionId,
        passport: {
          jti: r.passport.jti,
          purpose: r.passport.purpose,
          agent: r.passport.agent,
        },
        capability: r.capability,
        resource: r.resource,
        requestMethod: r.requestMethod,
        requestPath: r.requestPath,
        model: r.modelId ? {
          id: r.modelId,
          provider: r.modelProvider,
        } : null,
        outcome: r.outcome,
        outcomeReason: r.outcomeReason,
        errorCode: r.errorCode,
        cost: r.costCurrency && r.costAmount ? {
          currency: r.costCurrency,
          amount: r.costAmount,
        } : null,
        startedAt: r.startedAt.toISOString(),
        completedAt: r.completedAt.toISOString(),
        durationMs: r.durationMs,
        createdAt: r.createdAt.toISOString(),
      })),
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + receipts.length < total,
      },
    });

  } catch (error) {
    console.error('[evidence-list] List error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
