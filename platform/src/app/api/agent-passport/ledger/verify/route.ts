import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyMerkleInclusion, type MerkleProofStep } from "@/lib/agent-passport/cold-ledger";

export const dynamic = "force-dynamic";

const verifyProofSchema = z.object({
  leafHash: z.string().min(32),
  root: z.string().min(32),
  proof: z.array(
    z.object({
      position: z.enum(["left", "right"]),
      hash: z.string().min(32),
    })
  ),
  chunkId: z.string().optional(),
});

/**
 * POST /api/agent-passport/ledger/verify
 *
 * Verifies that a specific receipt or leaf hash is cryptographically included
 * in an archived cold ledger chunk via a Merkle inclusion proof.
 * Does not require reading the hot database or unpacking the cold storage chunk.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = verifyProofSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid verification request payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { leafHash, root, proof, chunkId } = parsed.data;

  // 1. If chunkId provided, verify that the root matches the registered chunk attestation
  if (chunkId) {
    const chunk = await prisma.ledgerChunkAttestation.findUnique({
      where: { chunkId },
    });
    if (!chunk) {
      return NextResponse.json(
        { error: `Chunk '${chunkId}' not found in registered ledger attestations.` },
        { status: 404 }
      );
    }
    if (chunk.merkleRoot.toLowerCase() !== root.toLowerCase()) {
      return NextResponse.json(
        {
          verified: false,
          error: "Provided Merkle root does not match registered chunk attestation root.",
          registeredRoot: chunk.merkleRoot,
          providedRoot: root,
        },
        { status: 400 }
      );
    }
  }

  // 2. Perform offline Merkle verification
  const isIncluded = verifyMerkleInclusion(leafHash, proof as MerkleProofStep[], root);

  return NextResponse.json({
    verified: isIncluded,
    leafHash,
    root,
    proofStepsCount: proof.length,
    timestamp: new Date().toISOString(),
  });
}
