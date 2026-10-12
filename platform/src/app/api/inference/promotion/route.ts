/**
 * POST /api/inference/promotion
 *
 * Multidimensional Promotion Gate API (Decision Revisit Implementation)
 *
 * Evaluates client telemetry against the 8 workload SLO dimensions to determine
 * whether a workload is ready to graduate from EXPERIMENTAL → OPTIONAL → DEFAULT_LOCAL.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { evaluateWorkloadPromotion } from '@/lib/inference/promotion-gate';

export const dynamic = 'force-dynamic';

const TelemetryPayloadSchema = z.object({
  workloadName: z.string().trim().min(1).max(100),
  hasHardwareAcceleration: z.boolean(),
  availableMemoryMb: z.number().nonnegative(),
  coldStartLatencyMs: z.number().nonnegative(),
  sustainedThroughputTokensPerSec: z.number().nonnegative(),
  thermalStabilityRisePct: z.number().nonnegative(),
  structuredOutputSuccessPct: z.number().min(0).max(100),
  taskQualityParityPct: z.number().min(0).max(100),
  inferenceFailureRatePct: z.number().min(0).max(100),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = TelemetryPayloadSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid telemetry payload', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const verdict = await evaluateWorkloadPromotion(parsed.data);

    return NextResponse.json(verdict, { status: 200 });
  } catch (error) {
    console.error('[inference/promotion] Evaluation error:', error);
    return NextResponse.json(
      { error: 'Failed to evaluate workload promotion' },
      { status: 500 }
    );
  }
}
