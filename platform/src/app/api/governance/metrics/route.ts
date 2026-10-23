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
  } catch {
    console.error('[governance/metrics] data-source query failed');
    return NextResponse.json(
      { error: 'Failed to compute governance metrics telemetry' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
