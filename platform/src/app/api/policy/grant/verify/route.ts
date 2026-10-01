/**
 * POST /api/policy/grant/verify
 * 
 * Verify an execution grant before using it
 * 
 * Authentication: Not required (grant signature verification is sufficient)
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sha256 } from '@/lib/agent-passport/crypto';
import { z } from 'zod';

const VerifyGrantSchema = z.object({
  grantId: z.string().min(1),
  signature: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    // Parse request
    const body = await request.json();
    const validationResult = VerifyGrantSchema.safeParse(body);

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

    const { grantId, signature } = validationResult.data;

    // Find grant in policy decisions
    const decision = await prisma.policyDecision.findUnique({
      where: { grantId },
      include: {
        passport: {
          select: {
            jti: true,
            isRevoked: true,
            expiresAt: true,
          },
        },
      },
    });

    if (!decision) {
      return NextResponse.json({
        valid: false,
        reason: 'Grant not found',
      });
    }

    // Check decision was ALLOW
    if (decision.decision !== 'ALLOW') {
      return NextResponse.json({
        valid: false,
        reason: 'Grant was not approved',
      });
    }

    // Check grant not expired
    const now = new Date();
    if (decision.grantExpiresAt && decision.grantExpiresAt < now) {
      return NextResponse.json({
        valid: false,
        reason: 'Grant expired',
      });
    }

    // Check grant not already used (for SINGLE_USE)
    if (decision.grantType === 'SINGLE_USE') {
      const used = await prisma.evidenceReceipt.findFirst({
        where: { decisionId: decision.decisionId },
      });

      if (used) {
        return NextResponse.json({
          valid: false,
          reason: 'Grant already used',
        });
      }
    }

    // Check remaining uses (for COUNT_LIMITED)
    if (decision.grantType === 'COUNT_LIMITED' && decision.grantRemainingUses !== null) {
      if (decision.grantRemainingUses <= 0) {
        return NextResponse.json({
          valid: false,
          reason: 'Grant uses exhausted',
        });
      }
    }

    // Check passport not revoked
    if (decision.passport.isRevoked) {
      return NextResponse.json({
        valid: false,
        reason: 'Passport revoked',
      });
    }

    // Check passport not expired
    if (decision.passport.expiresAt < now) {
      return NextResponse.json({
        valid: false,
        reason: 'Passport expired',
      });
    }

    // Verify signature
    if (decision.grantSignature !== signature) {
      return NextResponse.json({
        valid: false,
        reason: 'Invalid grant signature',
      });
    }

    // All checks passed
    return NextResponse.json({
      valid: true,
      decisionId: decision.decisionId,
      capability: decision.capability,
      resource: decision.resource,
      grantType: decision.grantType,
      expiresAt: decision.grantExpiresAt?.toISOString(),
      remainingUses: decision.grantRemainingUses,
    });

  } catch (error) {
    console.error('[grant-verify] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
