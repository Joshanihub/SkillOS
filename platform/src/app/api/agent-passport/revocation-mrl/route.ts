import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import { syncRevocationEpoch, isJtiRevokedFast, revokePassportFast } from "@/lib/agent-passport/revocation-mrl";

export const dynamic = "force-dynamic";

const revokeRequestSchema = z.object({
  jti: z.string().min(1),
  reason: z.string().min(3),
});

/**
 * GET /api/agent-passport/revocation-mrl
 *
 * Public endpoint returning the latest signed revocation epoch manifest,
 * Merkle revocation root, and total revoked count.
 * Query parameter `?jti=...` enables instant $O(1)$ revocation status lookup.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const jti = searchParams.get("jti");

  const manifest = await syncRevocationEpoch();

  if (jti) {
    const isRevoked = await isJtiRevokedFast(jti);
    return NextResponse.json({
      jti,
      isRevoked,
      epoch: manifest.epoch,
      revocationRoot: manifest.revocationRoot,
      checkedAt: new Date().toISOString(),
    });
  }

  return NextResponse.json(manifest, {
    headers: { "Cache-Control": "public, max-age=10, s-maxage=30" },
  });
}

/**
 * POST /api/agent-passport/revocation-mrl
 *
 * Admin endpoint to revoke a passport and immediately roll the Merkle revocation epoch.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Administrator access required to revoke agent passports." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = revokeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid revocation request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const newManifest = await revokePassportFast(parsed.data.jti, parsed.data.reason);

  return NextResponse.json({
    success: true,
    revokedJti: parsed.data.jti,
    updatedEpoch: newManifest,
  });
}
