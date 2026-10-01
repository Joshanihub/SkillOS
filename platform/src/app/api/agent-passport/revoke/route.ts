/**
 * POST /api/agent-passport/revoke
 * 
 * Revoke an Agent Passport immediately
 * 
 * Authentication: Required
 * Authorization: User must own the passport or be admin
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import type { RevokePassportRequest } from '@/lib/agent-passport/types';
import { z } from 'zod';

const RevokePassportSchema = z.object({
  jti: z.string().min(1),
  reason: z.string().min(10).max(500),
  revokeChain: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  try {
    // Authenticate
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Parse request
    const body = await request.json();
    const validationResult = RevokePassportSchema.safeParse(body);
    
    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid request format',
          code: 'VALIDATION_FAILED',
          details: validationResult.error.errors,
        },
        { status: 400 }
      );
    }

    const { jti, reason, revokeChain } = validationResult.data;

    // Find passport
    const passport = await prisma.agentPassport.findUnique({
      where: { jti },
      include: {
        agent: {
          select: { ownerId: true },
        },
      },
    });

    if (!passport) {
      return NextResponse.json(
        { error: 'Passport not found', code: 'PASSPORT_NOT_FOUND' },
        { status: 404 }
      );
    }

    // Check authorization
    const isOwner = passport.issuer === session.user.id || passport.agent.ownerId === session.user.id;
    const isAdmin = session.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'Access denied', code: 'ACCESS_DENIED' },
        { status: 403 }
      );
    }

    // Check if already revoked
    if (passport.isRevoked) {
      return NextResponse.json(
        { error: 'Passport already revoked', code: 'ALREADY_REVOKED' },
        { status: 400 }
      );
    }

    const now = new Date();

    // Revoke passport
    await prisma.agentPassport.update({
      where: { jti },
      data: {
        isRevoked: true,
        revokedAt: now,
        revocationReason: reason,
      },
    });

    let revokedCount = 1;

    // Revoke delegation chain if requested
    if (revokeChain) {
      const childPassports = await revokeChildPassports(jti, reason);
      revokedCount += childPassports;
    }

    // Log revocation in audit trail
    await prisma.adminAuditLog.create({
      data: {
        userId: session.user.id,
        action: 'passport_revoked',
        resourceType: 'agent_passport',
        resourceId: passport.id,
        details: {
          jti,
          reason,
          revokeChain,
          revokedCount,
        },
        ipAddress: request.headers.get('x-forwarded-for') || undefined,
        userAgent: request.headers.get('user-agent') || undefined,
      },
    });

    return NextResponse.json({
      success: true,
      jti,
      revokedAt: now.toISOString(),
      revokedCount,
      message: revokeChain
        ? `Revoked passport and ${revokedCount - 1} child delegations`
        : 'Passport revoked successfully',
    });

  } catch (error) {
    console.error('[passport-revoke] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

/**
 * Recursively revoke all child passports in delegation chain
 */
async function revokeChildPassports(parentJti: string, reason: string): Promise<number> {
  // Find parent passport ID
  const parentPassport = await prisma.agentPassport.findUnique({
    where: { jti: parentJti },
    select: { id: true },
  });

  if (!parentPassport) return 0;

  // Find all direct children
  const childPassports = await prisma.agentPassport.findMany({
    where: {
      parentPassportId: parentPassport.id,
      isRevoked: false,
    },
    select: { id: true, jti: true },
  });

  if (childPassports.length === 0) return 0;

  const now = new Date();

  // Revoke all children
  await prisma.agentPassport.updateMany({
    where: {
      id: { in: childPassports.map(c => c.id) },
    },
    data: {
      isRevoked: true,
      revokedAt: now,
      revocationReason: `Parent revoked: ${reason}`,
    },
  });

  // Recursively revoke grandchildren
  let grandchildCount = 0;
  for (const child of childPassports) {
    grandchildCount += await revokeChildPassports(child.jti, reason);
  }

  return childPassports.length + grandchildCount;
}
