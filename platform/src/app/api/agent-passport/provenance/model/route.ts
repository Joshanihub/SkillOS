import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";

export const dynamic = "force-dynamic";

const unavailableResponse = {
  error: "Independent model provenance verification is not configured. No model is certified by this endpoint.",
  code: "MODEL_PROVENANCE_UNAVAILABLE",
};

function unavailable(): NextResponse {
  return NextResponse.json(unavailableResponse, {
    status: 503,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * GET /api/agent-passport/provenance/model
 *
 * Model provenance stays unavailable until independently sourced provider
 * manifests and verifiable signatures are configured. Static model names and
 * caller-supplied digests are not evidence of model weights or lineage.
 */
export async function GET(_request: NextRequest): Promise<NextResponse> {
  return unavailable();
}

/**
 * POST /api/agent-passport/provenance/model
 *
 * Certification is disabled until an independent provenance source and a
 * durable signing and verification path are configured.
 */
export async function POST(_request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as { githubUsername?: string } | undefined)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Administrator access required.", code: "FORBIDDEN" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  return unavailable();
}
