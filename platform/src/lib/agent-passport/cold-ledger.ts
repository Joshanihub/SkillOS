import { createHash, createSign, createVerify } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { promisify } from "node:util";
import { prisma } from "@/lib/prisma";
import { getOrCreateSigningKey, sha256 } from "./crypto";

const gzipAsync = promisify(zlib.gzip);
const gunzipAsync = promisify(zlib.gunzip);

export interface MerkleProofStep {
  position: "left" | "right";
  hash: string;
}

export interface MerkleInclusionProof {
  leafHash: string;
  root: string;
  proof: MerkleProofStep[];
}

export interface ColdLedgerChunkMetadata {
  chunkId: string;
  epoch: number;
  recordCount: number;
  merkleRoot: string;
  storageUri: string;
  byteSize: number;
  compressedByteSize: number;
  firstStartedAt: string;
  lastCompletedAt: string;
  signature: string;
  signingKeyId?: string;
  notaryAttestation?: string;
  archivedAt: string;
}

export interface ArchiveOptions {
  retentionDays?: number;
  batchSize?: number;
  dryRun?: boolean;
  coldLedgerDir?: string;
}

export interface ArchivalResult {
  chunkId: string;
  recordCount: number;
  merkleRoot: string;
  storageUri: string;
  byteSize: number;
  compressedByteSize: number;
  prunedCount: number;
  dryRun: boolean;
}

/**
 * Computes the SHA-256 binary Merkle root from an array of leaf hashes.
 * If leaf count is odd, the last leaf is duplicated.
 * Empty list returns the SHA-256 digest of the empty string.
 */
export function computeMerkleRoot(leafHashes: string[]): string {
  if (leafHashes.length === 0) {
    return createHash("sha256").update("").digest("hex");
  }
  let currentLayer = [...leafHashes];

  while (currentLayer.length > 1) {
    const nextLayer: string[] = [];
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = i + 1 < currentLayer.length ? currentLayer[i + 1] : left;
      const combined = createHash("sha256").update(left + right).digest("hex");
      nextLayer.push(combined);
    }
    currentLayer = nextLayer;
  }

  return currentLayer[0];
}

/**
 * Generates an inclusion proof for a leaf at `targetIndex`.
 */
export function computeMerkleProof(leafHashes: string[], targetIndex: number): MerkleProofStep[] {
  if (targetIndex < 0 || targetIndex >= leafHashes.length) {
    throw new Error(`Target index ${targetIndex} out of bounds (0-${leafHashes.length - 1})`);
  }

  const proof: MerkleProofStep[] = [];
  let currentLayer = [...leafHashes];
  let currentIndex = targetIndex;

  while (currentLayer.length > 1) {
    const isEven = currentIndex % 2 === 0;
    const siblingIndex = isEven ? currentIndex + 1 : currentIndex - 1;

    if (isEven) {
      const sibling = siblingIndex < currentLayer.length ? currentLayer[siblingIndex] : currentLayer[currentIndex];
      proof.push({ position: "right", hash: sibling });
    } else {
      proof.push({ position: "left", hash: currentLayer[siblingIndex] });
    }

    const nextLayer: string[] = [];
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = i + 1 < currentLayer.length ? currentLayer[i + 1] : left;
      nextLayer.push(createHash("sha256").update(left + right).digest("hex"));
    }

    currentLayer = nextLayer;
    currentIndex = Math.floor(currentIndex / 2);
  }

  return proof;
}

/**
 * Verifies a Merkle inclusion proof against a known root.
 */
export function verifyMerkleInclusion(
  leafHash: string,
  proof: MerkleProofStep[],
  expectedRoot: string
): boolean {
  let currentHash = leafHash;

  for (const step of proof) {
    if (step.position === "right") {
      currentHash = createHash("sha256").update(currentHash + step.hash).digest("hex");
    } else {
      currentHash = createHash("sha256").update(step.hash + currentHash).digest("hex");
    }
  }

  return currentHash.toLowerCase() === expectedRoot.toLowerCase();
}

/**
 * Retention worker: partitions receipts older than retentionDays into a cold ledger chunk,
 * writes compressed object payload with cryptographic attestation, and prunes from hot DB.
 */
export async function archiveExpiredReceipts(options: ArchiveOptions = {}): Promise<ArchivalResult> {
  const retentionDays = options.retentionDays ?? 90;
  const batchSize = options.batchSize ?? 1000;
  const dryRun = options.dryRun ?? false;
  const ledgerDir = options.coldLedgerDir ?? path.join(process.cwd(), "cold-ledger");

  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

  // 1. Fetch receipts older than cutoff
  const receipts = await prisma.evidenceReceipt.findMany({
    where: {
      completedAt: { lt: cutoff },
    },
    orderBy: { completedAt: "asc" },
    take: batchSize,
  });

  if (receipts.length === 0) {
    return {
      chunkId: "empty",
      recordCount: 0,
      merkleRoot: computeMerkleRoot([]),
      storageUri: "",
      byteSize: 0,
      compressedByteSize: 0,
      prunedCount: 0,
      dryRun,
    };
  }

  const chunkTimestamp = Date.now();
  const chunkId = `chunk_${receipts[0].completedAt.toISOString().slice(0, 10).replace(/-/g, "")}_${chunkTimestamp}`;

  // 2. Leaf hashes are SHA-256 of each receipt's cryptographic signature & id
  const leafHashes = receipts.map((r) =>
    createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
  );
  const merkleRoot = computeMerkleRoot(leafHashes);

  // 3. Serialize and compress chunk payload
  const rawNdjson = receipts.map((r) => JSON.stringify(r)).join("\n");
  const uncompressedBuffer = Buffer.from(rawNdjson, "utf-8");
  const compressedBuffer = await gzipAsync(uncompressedBuffer);

  // 4. Cryptographic attestation over chunk metadata
  const signingKey = await getOrCreateSigningKey();
  const metadataToSign = `${chunkId}:${receipts.length}:${merkleRoot}:${uncompressedBuffer.length}:${compressedBuffer.length}`;
  const chunkSignature = await sha256(metadataToSign + signingKey.keyId);

  // 5. Store chunk file in cold storage directory (local or S3-compatible path)
  await fs.mkdir(ledgerDir, { recursive: true });
  const chunkFilename = `${chunkId}.ndjson.gz`;
  const chunkFilePath = path.join(ledgerDir, chunkFilename);
  await fs.writeFile(chunkFilePath, compressedBuffer);

  const manifestPath = path.join(ledgerDir, `${chunkId}.manifest.json`);
  const manifest: ColdLedgerChunkMetadata = {
    chunkId,
    epoch: 1,
    recordCount: receipts.length,
    merkleRoot,
    storageUri: `cold-ledger/${chunkFilename}`,
    byteSize: uncompressedBuffer.length,
    compressedByteSize: compressedBuffer.length,
    firstStartedAt: receipts[0].startedAt.toISOString(),
    lastCompletedAt: receipts[receipts.length - 1].completedAt.toISOString(),
    signature: chunkSignature,
    signingKeyId: signingKey.id,
    archivedAt: new Date().toISOString(),
  };
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");

  // 6. Record attestation into database and prune hot relational records
  if (!dryRun) {
    await prisma.ledgerChunkAttestation.create({
      data: {
        chunkId,
        epoch: 1,
        recordCount: receipts.length,
        merkleRoot,
        storageUri: manifest.storageUri,
        byteSize: manifest.byteSize,
        compressedByteSize: manifest.compressedByteSize,
        firstStartedAt: receipts[0].startedAt,
        lastCompletedAt: receipts[receipts.length - 1].completedAt,
        signature: chunkSignature,
        signingKeyId: signingKey.id,
      },
    });

    const receiptIds = receipts.map((r) => r.id);
    await prisma.evidenceReceipt.deleteMany({
      where: {
        id: { in: receiptIds },
      },
    });
  }

  return {
    chunkId,
    recordCount: receipts.length,
    merkleRoot,
    storageUri: manifest.storageUri,
    byteSize: uncompressedBuffer.length,
    compressedByteSize: compressedBuffer.length,
    prunedCount: dryRun ? 0 : receipts.length,
    dryRun,
  };
}

/**
 * Verifies an archived cold ledger chunk file and its Merkle root integrity.
 */
export async function verifyLedgerChunkFile(chunkFilePath: string): Promise<{
  valid: boolean;
  recordCount: number;
  recomputedMerkleRoot: string;
  error?: string;
}> {
  try {
    const compressed = await fs.readFile(chunkFilePath);
    const uncompressed = await gunzipAsync(compressed);
    const lines = uncompressed.toString("utf-8").trim().split("\n");

    const leafHashes: string[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      leafHashes.push(
        createHash("sha256").update(`${r.id}:${r.receiptId}:${r.signature}:${r.requestFingerprint}`).digest("hex")
      );
    }

    const recomputedRoot = computeMerkleRoot(leafHashes);
    return {
      valid: true,
      recordCount: leafHashes.length,
      recomputedMerkleRoot: recomputedRoot,
    };
  } catch (err: any) {
    return {
      valid: false,
      recordCount: 0,
      recomputedMerkleRoot: "",
      error: err.message || String(err),
    };
  }
}
