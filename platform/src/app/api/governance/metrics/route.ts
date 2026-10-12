/**
 * GET /api/governance/metrics
 *
 * Public Governance Plane Metrics Telemetry Endpoint
 *
 * Exposes the 7 Metrics That Matter from docs/strategy/AGENT-GOVERNANCE-PLANE-2027.md:
 * - passportComplianceRate
 * - decisionLatencyP50Ms & decisionLatencyP95Ms
 * - blockedActionsCount
 * - receiptVerificationSuccessRate
 * - meanTimeToInvestigateMins
 * - activeAdapterCoverage
 * - conformanceFalsePositiveRate
 */

import { NextResponse } from 'next/server';
import { computeGovernanceMetrics } from '@/lib/agent-passport/metrics';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const report = await computeGovernanceMetrics();
    return NextResponse.json(report, {
      headers: {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
      },
    });
  } catch (error) {
    console.error('[governance/metrics] Error computing metrics:', error);
    return NextResponse.json(
      { error: 'Failed to compute governance metrics telemetry' },
      { status: 500 }
    );
  }
}
