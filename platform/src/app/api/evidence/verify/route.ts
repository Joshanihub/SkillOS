/**
 * POST /api/evidence/verify
 * 
 * Verify an evidence receipt signature
 * 
 * Authentication: Not required (public endpoint for external verification)
 * Use case: Third parties verifying exported receipts
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyReceiptSignature } from '@/lib/agent-passport/evidence';
import type { EvidenceReceipt } from '@/lib/agent-passport/types';
import { z } from 'zod';

const VerifyReceiptSchema = z.object({
  receiptId: z.string().min(1),
  signature: z.string().min(1),
  // Optional: provide full receipt for offline verification
  receipt: z.object({
    receiptId: z.string(),
    decisionId: z.string(),
    passportJti: z.string(),
    policyHash: z.string(),
    capability: z.string(),
    resource: z.string(),
    requestFingerprint: z.string(),
    outcome: z.enum(['COMPLETED', 'FAILED', 'NOT_EXECUTED', 'INCONCLUSIVE']),
    startedAt: z.string(),
    completedAt: z.string(),
  }).optional(),
  publicKey: z.string().optional(), // Hex-encoded public key for offline verification
});

export async function POST(request: NextRequest) {
  try {
    // Parse request
    const body = await request.json();
    const validationResult = VerifyReceiptSchema.safeParse(body);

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

    const { receiptId, signature, receipt: providedReceipt, publicKey } = validationResult.data;

    // Mode 1: Online verification (check database)
    if (!providedReceipt) {
      const storedReceipt = await prisma.evidenceReceipt.findUnique({
        where: { receiptId },
        include: {
          signingKey: {
            select: { publicKey: true },
          },
        },
      });

      if (!storedReceipt) {
        return NextResponse.json({
          valid: false,
          reason: 'Receipt not found in database',
        });
      }

      // Check signature matches
      if (storedReceipt.signature !== signature) {
        return NextResponse.json({
          valid: false,
          reason: 'Signature mismatch',
        });
      }

      return NextResponse.json({
        valid: true,
        receipt: {
          receiptId: storedReceipt.receiptId,
          decisionId: storedReceipt.decisionId,
          capability: storedReceipt.capability,
          resource: storedReceipt.resource,
          outcome: storedReceipt.outcome,
          startedAt: storedReceipt.startedAt.toISOString(),
          completedAt: storedReceipt.completedAt.toISOString(),
        },
        verifiedAt: new Date().toISOString(),
      });
    }

    // Mode 2: Offline verification (with provided receipt and public key)
    if (!publicKey) {
      return NextResponse.json({
        valid: false,
        reason: 'Public key required for offline verification',
      });
    }

    const publicKeyBytes = Buffer.from(publicKey, 'hex');

    const isValid = await verifyReceiptSignature(
      {
        ...providedReceipt,
        id: '',
        requestMethod: undefined,
        requestPath: undefined,
        modelId: undefined,
        modelProvider: undefined,
        modelConfigHash: undefined,
        resultArtifactHash: undefined,
        resultSize: undefined,
        approvalId: undefined,
        outcomeReason: undefined,
        errorCode: undefined,
        cost: undefined,
        durationMs: undefined,
        signature,
        createdAt: new Date().toISOString(),
      },
      publicKeyBytes
    );

    return NextResponse.json({
      valid: isValid,
      receipt: providedReceipt,
      verifiedAt: new Date().toISOString(),
      verificationMode: 'offline',
    });

  } catch (error) {
    console.error('[evidence-verify] Verification error:', error);
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
