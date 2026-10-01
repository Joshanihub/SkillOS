/**
 * POST /api/policy/authorize
 * 
 * Evaluate authorization request and return typed decision
 * 
 * Authentication: Not required (passport verification is sufficient)
 * Rate limiting: Apply to prevent abuse
 * 
 * Returns: ALLOW | DENY | REQUIRE_APPROVAL | INCONCLUSIVE
 */

import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/agent-passport/policy';
import type { AuthorizationRequest } from '@/lib/agent-passport/types';
import { z } from 'zod';

const AuthorizeRequestSchema = z.object({
  passport: z.string().min(1),
  capability: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  resource: z.string().regex(/^[a-z_]+:[a-zA-Z0-9_/*-]+$/),
  intent: z.string().min(10).max(500),
  context: z.record(z.unknown()).optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Parse request
    const body = await request.json();
    const validationResult = AuthorizeRequestSchema.safeParse(body);
    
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

    const authRequest: AuthorizationRequest = validationResult.data;

    // Extract context
    const requestIp = request.headers.get('x-forwarded-for') || 
                      request.headers.get('x-real-ip') || 
                      undefined;
    const userAgent = request.headers.get('user-agent') || undefined;

    // Evaluate authorization
    const decision = await authorize(authRequest, {
      requestIp,
      userAgent,
      timestamp: new Date(),
    });

    // Return decision with appropriate HTTP status
    const statusCode = 
      decision.decision === 'ALLOW' ? 200 :
      decision.decision === 'DENY' ? 403 :
      decision.decision === 'REQUIRE_APPROVAL' ? 202 :
      503; // INCONCLUSIVE

    return NextResponse.json(decision, { status: statusCode });

  } catch (error) {
    console.error('[policy-authorize] Unexpected error:', error);
    
    // Return INCONCLUSIVE on unexpected errors (never fail open)
    return NextResponse.json(
      {
        decision: 'INCONCLUSIVE',
        decisionId: `dec_error_${Date.now()}`,
        reason: 'Authorization system error',
        policyReference: {
          hash: 'error',
          version: 'error',
          name: 'Error State',
        },
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
