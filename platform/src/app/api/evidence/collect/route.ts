/**
 * POST /api/evidence/collect
 * 
 * Create an evidence receipt for an executed action
 * 
 * Authentication: Required (must own the passport or be the agent)
 * Note: This is called by provider adapters after execution
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { collectEvidence } from '@/lib/agent-passport/evidence';
import type { CollectEvidenceRequest } from '@/lib/agent-passport/evidence';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const MAX_COLLECT_BODY_BYTES = 64 * 1024;

const CollectEvidenceSchema = z.object({
  decisionId: z.string().min(1),
  passportJti: z.string().min(1),
  capability: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  resource: z.string().regex(/^[a-z_]+:[a-zA-Z0-9_/*-]+$/),
  request: z.object({
    method: z.string(),
    path: z.string(),
    body: z.unknown().optional(),
    headers: z.record(z.string(), z.string()).optional(),
  }),
  model: z.object({
    id: z.string(),
    provider: z.string(),
    config: z.record(z.string(), z.unknown()),
  }).optional(),
  result: z.object({
    artifact: z.unknown().optional(),
    size: z.number().optional(),
  }).optional(),
  approvalId: z.string().optional(),
  outcome: z.enum(['COMPLETED', 'FAILED', 'NOT_EXECUTED', 'INCONCLUSIVE']),
  outcomeReason: z.string().optional(),
  errorCode: z.string().optional(),
  cost: z.object({
    currency: z.string().length(3),
    amount: z.string().regex(/^\d+(\.\d{1,4})?$/),
  }).optional(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
});

export async function POST(request: NextRequest) {
  try {
    // Authenticate
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Bound caller-provided outcome data before parsing or hashing it.
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_COLLECT_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body is too large', code: 'BODY_TOO_LARGE' }, { status: 413 });
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Request body must be valid JSON', code: 'INVALID_JSON' }, { status: 400 });
    }

    const validationResult = CollectEvidenceSchema.safeParse(body);

    if (!validationResult.success) {
      return NextResponse.json(
        {
          error: 'Invalid request format',
          code: 'VALIDATION_FAILED',
          details: validationResult.error.issues,
        },
        { status: 400 }
      );
    }

    const decision = await prisma.policyDecision.findUnique({
      where: { decisionId: validationResult.data.decisionId },
      include: { passport: { select: { jti: true, issuer: true, subject: true } } },
    });
    if (!decision) {
      return NextResponse.json({ error: 'Decision not found', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (decision.passport.jti !== validationResult.data.passportJti) {
      return NextResponse.json({ error: 'Passport does not match the decision', code: 'PASSPORT_MISMATCH' }, { status: 400 });
    }
    const isOwner = decision.passport.issuer === session.user.id || decision.passport.subject === session.user.id;
    const isAdmin = session.user.role === 'platform_owner';
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: 'Access denied', code: 'ACCESS_DENIED' }, { status: 403 });
    }

    const evidenceRequest: CollectEvidenceRequest = {
      ...validationResult.data,
      startedAt: new Date(validationResult.data.startedAt),
      completedAt: new Date(validationResult.data.completedAt),
      recordSource: 'AUTHENTICATED_USER_ASSERTION',
      recordedByUserId: session.user.id,
    };

    // Collect evidence (creates receipt)
    const receipt = await collectEvidence(evidenceRequest);

    return NextResponse.json({
      success: true,
      receipt: {
        id: receipt.id,
        receiptId: receipt.receiptId,
        decisionId: receipt.decisionId,
        outcome: receipt.outcome,
        signature: receipt.signature,
        signingKeyId: receipt.signingKeyId,
        recordSource: receipt.recordSource,
        recordedByUserId: receipt.recordedByUserId,
        createdAt: receipt.createdAt,
      },
      message: 'The receipt signs the authenticated submitter report. It does not independently prove that the reported action occurred.',
    });

  } catch (error) {
    console.error('[evidence-collect] Collection error:', error);

    // Check for specific errors
    if (error instanceof Error) {
      if (error.message.includes('not found')) {
        return NextResponse.json(
          { error: error.message, code: 'NOT_FOUND' },
          { status: 404 }
        );
      }
      if (error.message.includes('mismatch')) {
        return NextResponse.json(
          { error: error.message, code: 'VALIDATION_ERROR' },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
