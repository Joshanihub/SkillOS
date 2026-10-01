/**
 * GET /api/agent-passport/list
 * 
 * List user's Agent Passports
 * 
 * Authentication: Required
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
    const status = searchParams.get('status') || 'all'; // 'active' | 'expired' | 'revoked' | 'all'
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100);
    const offset = parseInt(searchParams.get('offset') || '0');

    // Build where clause
    const where: any = {
      OR: [
        { issuer: session.user.id },
        { subject: session.user.id },
      ],
    };

    const now = new Date();

    if (status === 'active') {
      where.isRevoked = false;
      where.expiresAt = { gt: now };
    } else if (status === 'expired') {
      where.isRevoked = false;
      where.expiresAt = { lte: now };
    } else if (status === 'revoked') {
      where.isRevoked = true;
    }

    // Get passports
    const [passports, total] = await Promise.all([
      prisma.agentPassport.findMany({
        where,
        include: {
          agent: {
            select: {
              agentId: true,
              name: true,
              platform: true,
              version: true,
            },
          },
          _count: {
            select: {
              authorizationDecisions: true,
              evidenceReceipts: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.agentPassport.count({ where }),
    ]);

    return NextResponse.json({
      passports: passports.map(p => ({
        id: p.id,
        jti: p.jti,
        agent: p.agent,
        purpose: p.purpose,
        capabilities: p.capabilities,
        resources: p.resources,
        policyName: p.policyName,
        issuedAt: p.issuedAt.toISOString(),
        expiresAt: p.expiresAt.toISOString(),
        isRevoked: p.isRevoked,
        revokedAt: p.revokedAt?.toISOString(),
        revocationReason: p.revocationReason,
        delegationDepth: p.delegationDepth,
        lastUsedAt: p.lastUsedAt?.toISOString(),
        usageCount: p.usageCount,
        usage: {
          decisions: p._count.authorizationDecisions,
          receipts: p._count.evidenceReceipts,
        },
        status: p.isRevoked
          ? 'revoked'
          : p.expiresAt <= now
          ? 'expired'
          : 'active',
      })),
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + passports.length < total,
      },
    });

  } catch (error) {
    console.error('[passport-list] List error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
