import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import { enrollConsortiumTrustee } from "@/lib/agent-passport/consortium-registry";
import { listConsortiumTrusteeStates } from "@/lib/agent-passport/consortium-registry-store";
import { getConsortiumGovernanceReadiness } from "@/lib/agent-passport/governance-store-shared";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const noStoreHeaders = { "Cache-Control": "no-store" };

const trusteeEnrollmentSchema = z.object({
  action: z.literal("enroll").optional(),
  consortiumId: z.string().trim().min(1).max(100),
  did: z.string().trim().min(8).max(256),
  name: z.string().trim().min(1).max(100),
  role: z.string().trim().min(1).max(100),
  publicKeyHex: z.string().trim().regex(/^(?:[a-fA-F0-9]{64})$/, "Expected a 32-byte Ed25519 public key in hex."),
  expiresAt: z.number().int().min(1),
  contactEmail: z.string().email().max(320).optional(),
  certFingerprint: z.string().trim().max(256).optional(),
}).strict();

async function currentAdmin(): Promise<{ actor: string } | null> {
  try {
    const session = await auth();
    const user = session?.user as ({ email?: string | null; githubUsername?: string | null } | undefined);
    if (!isConfiguredAdmin({ email: user?.email, githubHandle: user?.githubUsername })) return null;
    const actor = user?.email?.trim() || user?.githubUsername?.trim();
    return actor ? { actor } : null;
  } catch {
    return null;
  }
}

function unavailable(requestId: string): NextResponse {
  return NextResponse.json(
    { error: "Trustee storage is unavailable. Check the platform database status and retry.", code: "TRUSTEE_STORE_UNAVAILABLE", requestId },
    { status: 503, headers: noStoreHeaders },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const admin = await currentAdmin();
  if (!admin) return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN", requestId }, { status: 403, headers: noStoreHeaders });
  const consortiumId = request.nextUrl.searchParams.get("consortiumId")?.trim();
  if (!consortiumId) return NextResponse.json({ error: "consortiumId is required.", code: "CONSORTIUM_REQUIRED", requestId }, { status: 400, headers: noStoreHeaders });
  try {
    const [trustees, readiness] = await Promise.all([
      listConsortiumTrusteeStates(consortiumId),
      getConsortiumGovernanceReadiness(prisma, consortiumId),
    ]);
    return NextResponse.json({
      consortiumId,
      trustees,
      count: trustees.length,
      activeTrusteeCount: readiness.activeTrusteeCount,
      requiredTrusteeCount: readiness.requiredTrusteeCount,
      quorumExecutionAvailable: readiness.available,
      quorumReadinessReason: readiness.reason,
      requestId,
    }, { headers: noStoreHeaders });
  } catch {
    return unavailable(requestId);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const admin = await currentAdmin();
  if (!admin) return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN", requestId }, { status: 403, headers: noStoreHeaders });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return NextResponse.json({ error: "Request body exceeds 16 KiB.", code: "REQUEST_TOO_LARGE", requestId }, { status: 413, headers: noStoreHeaders });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON.", code: "INVALID_JSON", requestId }, { status: 400, headers: noStoreHeaders });
  }
  const parsed = trusteeEnrollmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid trustee enrollment.", code: "INVALID_TRUSTEE", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
  }

  try {
    const result = await enrollConsortiumTrustee({
      consortiumId: parsed.data.consortiumId,
      updatedBy: admin.actor,
      trustee: {
        did: parsed.data.did,
        name: parsed.data.name,
        role: parsed.data.role,
        publicKeyHex: parsed.data.publicKeyHex.toLowerCase(),
        tenantId: parsed.data.consortiumId,
        expiresAt: parsed.data.expiresAt,
        contactEmail: parsed.data.contactEmail,
        certFingerprint: parsed.data.certFingerprint,
      },
    });
    const readiness = await getConsortiumGovernanceReadiness(prisma, parsed.data.consortiumId);
    return NextResponse.json({
      success: true,
      trustee: result.configured,
      warnings: result.warnings,
      trustState: result.configured.status === "ACTIVE"
        ? "admin_attested_and_key_possession_verified"
        : "configured_pending_proof_of_possession",
      proofOfPossessionVerified: result.configured.status === "ACTIVE",
      activeTrusteeCount: readiness.activeTrusteeCount,
      requiredTrusteeCount: readiness.requiredTrusteeCount,
      quorumExecutionAvailable: readiness.available,
      quorumReadinessReason: readiness.reason,
      requestId,
    }, { status: 201, headers: noStoreHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Trustee enrollment failed.";
    const errorType = error instanceof Error ? error.name : "UnknownError";
    console.error(JSON.stringify({ component: "trustee-route", check: "persist-trustee-enrollment", requestId, errorType }));
    return NextResponse.json({ error: message, code: "TRUSTEE_ENROLLMENT_FAILED", requestId }, { status: 422, headers: noStoreHeaders });
  }
}
