/**
 * POST /api/agent-passport/verify
 * 
 * Verify an Agent Passport token
 * 
 * Authentication: Not required (public endpoint for offline verification)
 * Rate limiting: Apply strict limits to prevent abuse
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyPassport } from '@/lib/agent-passport/verify';
import { z } from 'zod';

const VerifyPassportSchema = z.object({
  passport: z.string().min(1),
  audience: z.string().optional().default('skillos-platform'),
  checkRevocation: z.boolean().optional().default(true),
  expectedPolicyHash: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Parse request
    const body = await request.json();
    const validationResult = VerifyPassportSchema.safeParse(body);
    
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

    const { passport, audience, checkRevocation, expectedPolicyHash } = validationResult.data;

    // Public key lookup
    const lookupPublicKey = async (keyId: string) => {
      const key = await prisma.ed25519KeyPair.findUnique({
        where: { keyId },
        select: { publicKey: true, isActive: true, expiresAt: true },
      });
      
      if (!key?.isActive) return null;
      if (key.expiresAt && key.expiresAt < new Date()) return null;
      
      return key.publicKey;
    };

    // Revocation check
    const checkRevocationFn = async (jti: string, issuedAt: number) => {
      const passportRecord = await prisma.agentPassport.findUnique({
        where: { jti },
        select: { isRevoked: true, revocationEpoch: true },
      });
      
      if (!passportRecord) return false;
      if (passportRecord.isRevoked) return true;
      if (passportRecord.revocationEpoch && issuedAt < passportRecord.revocationEpoch) return true;
      
      return false;
    };

    // Verify passport
    const result = await verifyPassport(
      passport,
      {
        audience,
        checkRevocation,
        expectedPolicyHash,
        maxDelegationDepth: 10,
      },
      lookupPublicKey,
      checkRevocation ? checkRevocationFn : undefined
    );

    if (!result.valid) {
      return NextResponse.json({
        valid: false,
        error: result.error,
        metadata: result.metadata,
      });
    }

    // Update usage tracking
    if (result.claims) {
      await prisma.agentPassport.update({
        where: { jti: result.claims.jti },
        data: {
          lastUsedAt: new Date(),
          usageCount: { increment: 1 },
        },
      }).catch(() => {
        // Non-fatal if tracking update fails
        console.warn('[passport-verify] Failed to update usage tracking');
      });
    }

    // Return verification result with limited claims (exclude sensitive data)
    return NextResponse.json({
      valid: true,
      claims: result.claims ? {
        jti: result.claims.jti,
        iss: result.claims.iss,
        sub: result.claims.sub,
        aud: result.claims.aud,
        iat: result.claims.iat,
        exp: result.claims.exp,
        agent: result.claims.agent,
        purpose: result.claims.purpose,
        capabilities: result.claims.capabilities,
        resources: result.claims.resources,
        policyVersion: result.claims.policyVersion,
        delegationDepth: result.claims.delegationChain.length,
      } : undefined,
      metadata: result.metadata,
    });

  } catch (error) {
    console.error('[passport-verify] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
