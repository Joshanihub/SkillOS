import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  enrollTrustee,
  listActiveTrustees,
  resolveTrusteeDID,
} from "@/lib/agent-passport/trustee-directory";

export const dynamic = "force-dynamic";

const enrollTrusteeSchema = z.object({
  did: z.string().min(8), // e.g. did:key:... or did:skillos:...
  name: z.string().min(2),
  role: z.string().min(2),
  publicKeyHex: z.string().min(64),
  expiresAt: z.number().int().positive(),
  tenantId: z.string().optional(),
  certFingerprint: z.string().optional(),
});

/**
 * GET /api/agent-passport/quorum/trustees
 *
 * Lists all enrolled governance trustees, or resolves a specific DID query with ?did=...
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const did = searchParams.get("did");
  const tenantId = searchParams.get("tenantId") || undefined;

  if (did) {
    const trustee = await resolveTrusteeDID(did);
    if (!trustee) {
      return NextResponse.json({ error: `Trustee '${did}' not found or inactive.` }, { status: 404 });
    }
    return NextResponse.json(trustee);
  }

  const trustees = listActiveTrustees(tenantId);
  return NextResponse.json({
    trustees,
    total: trustees.length,
  });
}

/**
 * POST /api/agent-passport/quorum/trustees
 *
 * Enrolls a new decentralized trustee into the governance quorum pool.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Administrator credentials required to enroll governance trustees." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = enrollTrusteeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid trustee document format", issues: parsed.error.issues }, { status: 400 });
  }

  const enrolled = enrollTrustee(parsed.data);
  return NextResponse.json({
    success: true,
    trustee: enrolled,
  }, { status: 201 });
}
