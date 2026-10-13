import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { archiveExpiredReceipts, computeMerkleRoot, verifyMerkleInclusion } from "@/lib/agent-passport/cold-ledger";

export const dynamic = "force-dynamic";

const archiveRequestSchema = z.object({
  retentionDays: z.number().int().min(1).max(3650).default(90),
  batchSize: z.number().int().min(1).max(10000).default(1000),
  dryRun: z.boolean().default(false),
});

/**
 * GET /api/agent-passport/ledger
 *
 * Lists archived cold-storage ledger chunk attestations with their Merkle roots,
 * byte sizes, record counts, and cryptographic signatures.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Administrator access required to inspect cold ledger archives." },
      { status: 403 }
    );
  }

  const { searchParams } = req.nextUrl;
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));

  try {
    const [chunks, total] = await Promise.all([
      prisma.ledgerChunkAttestation.findMany({
        orderBy: { archivedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.ledgerChunkAttestation.count(),
    ]);

    return NextResponse.json(
      {
        chunks,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to read cold ledger attestations.", details: error.message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/agent-passport/ledger
 *
 * Triggers an archival sweep of expired hot evidence receipts into an append-only
 * cold ledger chunk file with Merkle root attestation.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Administrator access required to trigger ledger archival." },
      { status: 403 }
    );
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    // defaults apply
  }

  const parsed = archiveRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid archive parameters", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const result = await archiveExpiredReceipts(parsed.data);
    return NextResponse.json(
      {
        success: true,
        archival: result,
      },
      { status: 200 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: "Cold ledger archival failed.", details: error.message },
      { status: 500 }
    );
  }
}
