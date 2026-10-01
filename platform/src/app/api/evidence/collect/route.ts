/**
 * POST /api/evidence/collect
 * 
 * Create an evidence receipt for an executed action
 * 
 * Authentication: Required (must own the passport or be the agent)
 * Note: This is called by provider adapters after execution
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { collectEvidence } from '@/lib/agent-passport/evidence';
import type { CollectEvidenceRequest } from '@/lib/agent-passport/evidence';
import { z } from 'zod';

const CollectEvidenceSchema = z.object({
  decisionId: z.string().min(1),
  passportJti: z.string().min(1),
  capability: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  resource: z.string().regex(/^[a-z_]+:[a-zA-Z0-9_/*-]+$/),
  request: z.object({
    method: z.string(),
    path: z.string(),
    body: z.unknown().optional(),
    headers: z.record(z.string()).optional(),
  }),
  model: z.object({
    id: z.string(),
    provider: z.string(),
    config: z.record(z.unknown()),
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
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Authentication required', code: 'UNAUTHORIZED' },
        { status: 401 }
      );
    }

    // Parse request
    const body = await request.json();
    const validationResult = CollectEvidenceSchema.safeParse(body);
    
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

    const evidenceRequest: CollectEvidenceRequest = {
      ...validationResult.data,
      startedAt: new Date(validationResult.data.startedAt),
      completedAt: new Date(validationResult.data.completedAt),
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
        createdAt: receipt.createdAt,
      },
      message: 'Evidence receipt created',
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
