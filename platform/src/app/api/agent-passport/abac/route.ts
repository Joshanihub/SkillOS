import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent-passport/abac
 *
 * ABAC evaluation is unavailable until identity attributes are verified by
 * trusted issuers and the policy result is enforced by the protected operation.
 * Caller-supplied MFA, device, network, or workload labels are not credentials.
 */
export async function POST(_request: NextRequest): Promise<NextResponse> {
  return NextResponse.json(
    {
      error: "ABAC is not an authorization boundary in this deployment. Trusted identity and enforcement are not configured.",
      code: "ABAC_ENFORCEMENT_UNAVAILABLE",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
