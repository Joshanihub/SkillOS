/**
 * POST /api/conformance/run
 *
 * Public Conformance Evaluation Endpoint (Phase D - Item 3)
 *
 * Runs the automated conformance verification suite on any declared tool or adapter.
 * Produces an empirical ConformanceEvaluationResult with cryptographic digest.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { evaluateToolConformance } from '@/lib/conformance-runner';

export const dynamic = 'force-dynamic';

const RunConformanceSchema = z.object({
  toolName: z.string().min(1).max(100),
  authRequirement: z.enum(['api_key', 'session', 'passport', 'none', 'unknown']).optional().default('api_key'),
  sideEffectClass: z.enum(['read', 'mutate', 'execute', 'financial', 'undeclared']).optional().default('read'),
  hasEvidence: z.boolean().optional().default(false),
  handlesUnavailable: z.boolean().optional().default(true),
  recordsPolicy: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = RunConformanceSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid conformance test payload', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const verdict = await evaluateToolConformance({
      name: parsed.data.toolName,
      authRequirement: parsed.data.authRequirement,
      sideEffectClass: parsed.data.sideEffectClass,
      hasEvidence: parsed.data.hasEvidence,
      handlesUnavailable: parsed.data.handlesUnavailable,
      recordsPolicy: parsed.data.recordsPolicy,
    });

    return NextResponse.json(verdict, { status: 200 });
  } catch (error) {
    console.error('[conformance/run] Evaluation error:', error);
    return NextResponse.json({ error: 'Failed to run conformance evaluation' }, { status: 500 });
  }
}
