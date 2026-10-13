import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";
import { createTransparencyCheckpoint, verifyTransparencyCheckpoint } from "@/lib/agent-passport/transparency-notary";

export const dynamic = "force-dynamic";

const checkpointRequestSchema = z.object({
  logId: z.string().default("skillos-transparency-v1"),
  chunkId: z.string().optional(),
});

/**
 * GET /api/agent-passport/notary
 *
 * Public endpoint to fetch the latest transparency checkpoints or verify a checkpoint.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const chunkId = searchParams.get("chunkId");

  if (chunkId) {
    const chunk = await prisma.ledgerChunkAttestation.findUnique({
      where: { chunkId },
    });
    if (!chunk) {
      return NextResponse.json({ error: `Chunk '${chunkId}' not found.` }, { status: 404 });
    }
    return NextResponse.json({
      chunkId: chunk.chunkId,
      merkleRoot: chunk.merkleRoot,
      recordCount: chunk.recordCount,
      notaryAttestation: chunk.notaryAttestation,
      signature: chunk.signature,
      archivedAt: chunk.archivedAt,
    });
  }

  const latestChunks = await prisma.ledgerChunkAttestation.findMany({
    orderBy: { archivedAt: "desc" },
    take: 10,
    select: {
      chunkId: true,
      merkleRoot: true,
      recordCount: true,
      notaryAttestation: true,
      archivedAt: true,
    },
  });

  return NextResponse.json({
    transparencyLedger: "skillos-global-notary",
    recentCheckpoints: latestChunks,
  }, { headers: { "Cache-Control": "public, max-age=60" } });
}

/**
 * POST /api/agent-passport/notary
 *
 * Admin endpoint to anchor a ledger chunk to the transparency notary.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Administrator access required to anchor notary checkpoints." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = checkpointRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request payload", issues: parsed.error.issues }, { status: 400 });
  }

  const { logId, chunkId } = parsed.data;

  // Find target chunk or latest chunk
  const chunk = chunkId
    ? await prisma.ledgerChunkAttestation.findUnique({ where: { chunkId } })
    : await prisma.ledgerChunkAttestation.findFirst({ orderBy: { archivedAt: "desc" } });

  if (!chunk) {
    return NextResponse.json({ error: "No cold ledger chunk available to anchor." }, { status: 404 });
  }

  const checkpoint = await createTransparencyCheckpoint({
    logId,
    treeSize: chunk.recordCount,
    merkleRoot: chunk.merkleRoot,
  });

  // Attach notary attestation to the chunk
  await prisma.ledgerChunkAttestation.update({
    where: { id: chunk.id },
    data: {
      notaryAttestation: JSON.stringify(checkpoint),
    },
  });

  return NextResponse.json({
    success: true,
    chunkId: chunk.chunkId,
    checkpoint,
  });
}
