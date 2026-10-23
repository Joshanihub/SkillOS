import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const unavailableResponse = {
  error: "Provider-backed enclave attestation is not configured. No hardware attestation was created or verified.",
  code: "ATTESTATION_PROVIDER_UNAVAILABLE",
};

/**
 * POST /api/agent-passport/attestation/enclave
 *
 * Hardware attestation stays unavailable until this platform has a provider
 * integration that validates the provider certificate chain and signature.
 * Caller-supplied measurements cannot establish that code ran in a TEE.
 */
export async function POST(_request: NextRequest): Promise<NextResponse> {
  return NextResponse.json(unavailableResponse, {
    status: 503,
    headers: { "Cache-Control": "no-store" },
  });
}
