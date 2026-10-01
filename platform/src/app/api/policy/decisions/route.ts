/**
 * GET /api/policy/decisions
 * 
 * List policy decisions for audit and debugging
 * 
 * Authentication: Required
 * Authorization: User can see their own decisions, admin can see all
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
    const decision = searchParams.get('decision'); // 'ALLOW' | 'DENY' | etc.
    const capability = searchParams.get('capability');
    const passportJti = searchParams.get('jti');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100);
    const offset = parseInt(searchParams.get('offset') || '0');

    // Build where clause
    const where: any = {};

    // Non-admin users can only see their own decisions
    if (session.user.role !== 'admin') {
      where.passport = {
        OR: [
          { issuer: session.user.id },
          { subject: session.user.id },
        ],
      };
    }

    if (decision) {
      where.decision = decision;
    }

    if (capability) {
      where.capability = capability;
    }

    if (passportJti) {
      where.passport = { ...where.passport, jti: passportJti };
    }

    // Get decisions
    const [decisions, total] = await Promise.all([
      prisma.policyDecision.findMany({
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
          policyBundle: {
            select: {
              name: true,
              version: true,
            },
          },
        },
        orderBy: { decidedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.policyDecision.count({ where }),
    ]);

    return NextResponse.json({
      decisions: decisions.map(d => ({
        id: d.id,
        decisionId: d.decisionId,
        decision: d.decision,
        reason: d.reason,
        capability: d.capability,
        resource: d.resource,
        intent: d.intent,
        passport: {
          jti: d.passport.jti,
          purpose: d.passport.purpose,
          agent: d.passport.agent,
        },
        policy: {
          name: d.policyBundle?.name || 'Default',
          version: d.policyBundle?.version || d.policyVersion,
          hash: d.policyHash,
        },
        grant: d.grantId ? {
          id: d.grantId,
          type: d.grantType,
          expiresAt: d.grantExpiresAt?.toISOString(),
        } : null,
        approvalRequestId: d.approvalRequestId,
        decidedAt: d.decidedAt.toISOString(),
      })),
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + decisions.length < total,
      },
    });

  } catch (error) {
    console.error('[policy-decisions] List error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
