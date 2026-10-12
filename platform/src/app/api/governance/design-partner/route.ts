/**
 * POST /api/governance/design-partner
 *
 * Design Partner Risk Assessment & Governance Profile Endpoint (Phase D - Item 5)
 *
 * Enrolls institutional design partners by modeling their primary risk
 * (unauthorized_publish, overspend, data_disclosure, untraceable_action)
 * and providing tailored policy boundaries, budget caps, and metrics tracking.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createDesignPartnerProfile } from '@/lib/agent-passport/design-partner';

export const dynamic = 'force-dynamic';

const DesignPartnerSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().email(),
  primaryRisk: z.enum([
    'unauthorized_publish',
    'overspend',
    'data_disclosure',
    'untraceable_action',
  ]),
  targetEnvironment: z.string().trim().min(2).max(80).optional().default('production'),
  estimatedMonthlyCalls: z.number().int().positive().optional().default(10000),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = DesignPartnerSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid design partner onboarding payload', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const profile = await createDesignPartnerProfile(parsed.data);

    return NextResponse.json(
      {
        success: true,
        message: `Design partner profile generated for ${profile.organizationName} targeting ${profile.primaryRisk}`,
        profile,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[governance/design-partner] Onboarding error:', error);
    return NextResponse.json(
      { error: 'Failed to process design partner onboarding' },
      { status: 500 }
    );
  }
}
