import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyMerkleInclusion, type MerkleProofStep } from "@/lib/agent-passport/cold-ledger";
import { readBoundedJsonRequest } from "@/lib/bounded-json-request";
import { MAX_MERKLE_VERIFY_JSON_BODY_BYTES } from "@/lib/agent-passport/schema-limits";

export const dynamic = "force-dynamic";

const MAX_MERKLE_PROOF_STEPS = 64;
const MAX_MERKLE_HASH_LENGTH = 256;

const verifyProofSchema = z.object({
  leafHash: z.string().min(32).max(MAX_MERKLE_HASH_LENGTH),
  root: z.string().min(32).max(MAX_MERKLE_HASH_LENGTH),
  proof: z.array(
    z.object({
      position: z.enum(["left", "right"]),
      hash: z.string().min(32).max(MAX_MERKLE_HASH_LENGTH),
    })
  ).max(MAX_MERKLE_PROOF_STEPS),
  chunkId: z.string().max(200).optional(),
});

/**
 * POST /api/agent-passport/ledger/verify
 *
 * Verifies that a specific receipt or leaf hash is cryptographically included
 * in an archived cold ledger chunk via a Merkle inclusion proof.
 * Does not require reading the hot database or unpacking the cold storage chunk.
 */
export async function POST(req: NextRequest) {
  const boundedBody = await readBoundedJsonRequest(req, { maxBytes: MAX_MERKLE_VERIFY_JSON_BODY_BYTES });
  if (boundedBody.status === "too_large") {
    return NextResponse.json({ error: "Request body is too large", code: "BODY_TOO_LARGE" }, { status: 413 });
  }
  if (boundedBody.status === "invalid_json") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = verifyProofSchema.safeParse(boundedBody.body);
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
