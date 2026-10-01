/**
 * POST /api/policy/approve
 * 
 * Approve or deny a pending authorization request
 * 
 * Authentication: Required
 * Authorization: User must own the approval request
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { generateSecureId } from '@/lib/agent-passport/crypto';
import type { ExecutionGrant } from '@/lib/agent-passport/types';
import { z } from 'zod';

const ApproveRequestSchema = z.object({
  approvalRequestId: z.string().min(1),
  approved: z.boolean(),
  reason: z.string().optional(),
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
    const validationResult = ApproveRequestSchema.safeParse(body);
    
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

    const { approvalRequestId, approved, reason } = validationResult.data;

    // Find approval request
    const approvalRequest = await prisma.approvalRequest.findUnique({
      where: { id: approvalRequestId },
      include: {
        policyDecisions: {
          include: {
            passport: {
              select: {
                jti: true,
                policyVersion: true,
                isRevoked: true,
                expiresAt: true,
              },
            },
          },
        },
      },
    });

    if (!approvalRequest) {
      return NextResponse.json(
        { error: 'Approval request not found', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    // Check authorization
    if (approvalRequest.userId !== session.user.id && session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Access denied', code: 'ACCESS_DENIED' },
        { status: 403 }
      );
    }

    // Check not already resolved
    if (approvalRequest.status !== 'pending') {
      return NextResponse.json(
        { error: 'Approval request already resolved', code: 'ALREADY_RESOLVED' },
        { status: 400 }
      );
    }

    // Check not expired
    const now = new Date();
    if (approvalRequest.expiresAt < now) {
      await prisma.approvalRequest.update({
        where: { id: approvalRequestId },
        data: { status: 'expired' },
      });

      return NextResponse.json(
        { error: 'Approval request expired', code: 'EXPIRED' },
        { status: 400 }
      );
    }

    // Get the policy decision
    const policyDecision = approvalRequest.policyDecisions[0];
    if (!policyDecision) {
      return NextResponse.json(
        { error: 'No policy decision linked', code: 'INVALID_STATE' },
        { status: 500 }
      );
    }

    // Update approval request
    await prisma.approvalRequest.update({
      where: { id: approvalRequestId },
      data: {
        status: approved ? 'approved' : 'denied',
        resolvedAt: now,
      },
    });

    if (approved) {
      // Generate execution grant
      const grantId = `grant_${generateSecureId()}`;

      const grant: ExecutionGrant = {
        id: grantId,
        type: 'SINGLE_USE',
        expiresAt: new Date(Date.now() + 300 * 1000).toISOString(), // 5 minutes
        signature: '', // Will be set below
      };

      // Sign grant
      const grantKey = await prisma.ed25519KeyPair.findFirst({
        where: {
          purpose: 'passport_signing',
          isActive: true,
        },
        orderBy: { createdAt: 'desc' },
      });

      if (grantKey) {
        const crypto = await import('crypto');
        const grantData = `${grantId}:${grant.type}:${grant.expiresAt}`;
        const hash = crypto.createHash('sha256');
        hash.update(grantData + grantKey.keyId);
        grant.signature = hash.digest('hex');
      }

      // Update policy decision with grant
      await prisma.policyDecision.update({
        where: { id: policyDecision.id },
        data: {
          decision: 'ALLOW',
          reason: `Approved by ${session.user.name || session.user.email}: ${reason || 'No reason provided'}`,
          grantId,
          grantType: grant.type,
          grantExpiresAt: new Date(grant.expiresAt),
          grantSignature: grant.signature,
        },
      });

      return NextResponse.json({
        success: true,
        approved: true,
        grant,
        message: 'Authorization approved - grant issued',
      });

    } else {
      // Update policy decision to DENY
      await prisma.policyDecision.update({
        where: { id: policyDecision.id },
        data: {
          decision: 'DENY',
          reason: `Denied by ${session.user.name || session.user.email}: ${reason || 'No reason provided'}`,
        },
      });

      return NextResponse.json({
        success: true,
        approved: false,
        message: 'Authorization denied',
      });
    }

  } catch (error) {
    console.error('[policy-approve] Approval error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
