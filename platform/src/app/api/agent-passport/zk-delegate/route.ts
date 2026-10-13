import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassport } from "@/lib/agent-passport/verify";
import { issueBlindedDelegationToken } from "@/lib/agent-passport/zk-delegation";

export const dynamic = "force-dynamic";

const zkDelegateSchema = z.object({
  parentPassport: z.string().min(1),
  targetAudience: z.string().min(1),
  capabilities: z.array(z.string()).min(1),
  resources: z.array(z.string()).min(1),
  validitySeconds: z.number().int().min(60).max(86400).default(3600),
});

/**
 * POST /api/agent-passport/zk-delegate
 *
 * Generates a privacy-preserving blinded delegation token.
 * The subject identity is cryptographically blinded via commitment,
 * allowing sub-agents to operate across multi-tenant or third-party boundaries
 * without leaking caller identity.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = zkDelegateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid delegation request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { parentPassport, targetAudience, capabilities, resources, validitySeconds } = parsed.data;

  const now = new Date();
  const lookupPublicKey = async (keyId: string) => {
    const key = await prisma.ed25519KeyPair.findUnique({
      where: { keyId },
      select: { publicKey: true, isActive: true, expiresAt: true },
    });
    if (!key?.isActive) return null;
    if (key.expiresAt && key.expiresAt < now) return null;
    return key.publicKey;
  };

  const checkRevocation = async (jti: string, issuedAt: number) => {
    const passport = await prisma.agentPassport.findUnique({
      where: { jti },
      select: { isRevoked: true, revocationEpoch: true },
    });
    if (!passport) return false;
    if (passport.isRevoked) return true;
    if (passport.revocationEpoch && issuedAt < passport.revocationEpoch) return true;
    return false;
  };

  // 1. Verify parent passport signature and active validity
  const verification = await verifyPassport(
    parentPassport,
    { audience: "skillos-platform", checkRevocation: true },
    lookupPublicKey,
    checkRevocation
  );

  if (!verification.valid || !verification.claims) {
    return NextResponse.json(
      { error: "Parent passport is invalid or revoked", reason: verification.error },
      { status: 403 }
    );
  }

  // 2. Issue blinded delegation token
  try {
    const { token, commitment } = await issueBlindedDelegationToken({
      parentClaims: verification.claims,
      targetAudience,
      capabilities,
      resources,
      validitySeconds,
    });

    return NextResponse.json(
      {
        success: true,
        token,
        blindingSalt: commitment.blindingSalt, // Returned only to delegator for later unblinding
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: "Blinded delegation failed", message: err.message },
      { status: 400 }
    );
  }
}
