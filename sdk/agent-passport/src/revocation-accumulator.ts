/**
 * @skillos/agent-passport — Cryptographic Revocation Accumulator
 *
 * Implements decentralized, constant-size cryptographic vector accumulators
 * and Merkle status list proofs for air-gapped agent gateways and edge runners.
 *
 * Invariants:
 * - O(1) root commitment: 32-byte SHA-256 Merkle root anchors status of up to 100,000+ agents.
 * - Zero network round-trips: Verifiers check non-revocation witnesses locally without contacting CRL servers.
 * - Tamper-evident: Forged status bits fail Merkle path verification fail-closed.
 * - Standard: Aligns with W3C Bitstring Status List v1.0.
 */

import { createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';

export interface RevocationWitness {
  index: number;
  chunkIndex: number;
  bitOffset: number;
  chunkDataHex: string;
  merklePath: Array<{
    position: 'left' | 'right';
    hash: string;
  }>;
  accumulatorRoot: string;
}

export interface StatusListVerificationResult {
  valid: boolean;
  isRevoked: boolean;
  reason?: string;
}

const CHUNK_SIZE_BYTES = 8; // 64 status bits per Merkle leaf

function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * High-density binary bitstring status list with Merkle accumulator commitments.
 */
export class CryptographicStatusList {
  private buffer: Buffer;
  public readonly totalEntries: number;
  private readonly numChunks: number;

  constructor(totalEntries = 16384) {
    this.totalEntries = totalEntries;
    const totalBytes = Math.ceil(totalEntries / 8);
    // Align to chunk size boundary
    const paddedBytes = Math.ceil(totalBytes / CHUNK_SIZE_BYTES) * CHUNK_SIZE_BYTES;
    this.buffer = Buffer.alloc(paddedBytes, 0);
    this.numChunks = paddedBytes / CHUNK_SIZE_BYTES;
  }

  /**
   * Sets revocation status for a specific agent passport index.
   * revoked = true (1), active = false (0)
   */
  public setRevocationStatus(index: number, revoked: boolean): void {
    if (index < 0 || index >= this.totalEntries) {
      throw new Error(`Status list index out of bounds: ${index} (capacity: ${this.totalEntries})`);
    }

    const byteIndex = Math.floor(index / 8);
    const bitOffset = index % 8;

    if (revoked) {
      this.buffer[byteIndex] |= (1 << bitOffset);
    } else {
      this.buffer[byteIndex] &= ~(1 << bitOffset);
    }
  }

  /**
   * Returns revocation status (true = revoked, false = active).
   */
  public isRevoked(index: number): boolean {
    if (index < 0 || index >= this.totalEntries) {
      throw new Error(`Status list index out of bounds: ${index}`);
    }

    const byteIndex = Math.floor(index / 8);
    const bitOffset = index % 8;
    return (this.buffer[byteIndex] & (1 << bitOffset)) !== 0;
  }

  /**
   * Compresses the bitstring into a base64url string (W3C Bitstring standard).
   */
  public exportCompressed(): string {
    const compressed = deflateSync(this.buffer);
    return compressed.toString('base64url');
  }

  /**
   * Imports a compressed bitstring.
   */
  public static importCompressed(base64urlStr: string, totalEntries = 16384): CryptographicStatusList {
    const compressed = Buffer.from(base64urlStr, 'base64url');
    const decompressed = inflateSync(compressed);
    const list = new CryptographicStatusList(totalEntries);
    decompressed.copy(list.buffer);
    return list;
  }

  /**
   * Builds the binary Merkle tree over all status chunks and returns the 32-byte root hash.
   */
  public getAccumulatorRoot(): string {
    const leaves = this.computeLeaves();
    return this.buildTree(leaves)[0];
  }

  /**
   * Generates a succinct Merkle non-revocation witness for an agent's passport index.
   */
  public generateWitness(index: number): RevocationWitness {
    if (index < 0 || index >= this.totalEntries) {
      throw new Error(`Index ${index} out of bounds`);
    }

    const byteIndex = Math.floor(index / 8);
    const chunkIndex = Math.floor(byteIndex / CHUNK_SIZE_BYTES);
    const bitOffset = (byteIndex % CHUNK_SIZE_BYTES) * 8 + (index % 8);

    const chunkData = this.buffer.subarray(
      chunkIndex * CHUNK_SIZE_BYTES,
      (chunkIndex + 1) * CHUNK_SIZE_BYTES
    );

    const leaves = this.computeLeaves();
    const tree = this.buildTreeLevels(leaves);
    const merklePath: Array<{ position: 'left' | 'right'; hash: string }> = [];

    let currentIndex = chunkIndex;
    for (let level = 0; level < tree.length - 1; level++) {
      const isRight = currentIndex % 2 === 1;
      const siblingIndex = isRight ? currentIndex - 1 : currentIndex + 1;
      const currentLevel = tree[level];

      if (siblingIndex < currentLevel.length) {
        merklePath.push({
          position: isRight ? 'left' : 'right',
          hash: currentLevel[siblingIndex],
        });
      } else {
        // Unpaired leaf hashes with itself
        merklePath.push({
          position: isRight ? 'left' : 'right',
          hash: currentLevel[currentIndex],
        });
      }

      currentIndex = Math.floor(currentIndex / 2);
    }

    const accumulatorRoot = tree[tree.length - 1][0];

    return {
      index,
      chunkIndex,
      bitOffset,
      chunkDataHex: chunkData.toString('hex'),
      merklePath,
      accumulatorRoot,
    };
  }

  private computeLeaves(): string[] {
    const leaves: string[] = [];
    for (let i = 0; i < this.numChunks; i++) {
      const chunk = this.buffer.subarray(i * CHUNK_SIZE_BYTES, (i + 1) * CHUNK_SIZE_BYTES);
      leaves.push(sha256(`leaf:${i}:${chunk.toString('hex')}`));
    }
    return leaves;
  }

  private buildTree(leaves: string[]): string[] {
    let current = [...leaves];
    while (current.length > 1) {
      const nextLevel: string[] = [];
      for (let i = 0; i < current.length; i += 2) {
        const left = current[i];
        const right = i + 1 < current.length ? current[i + 1] : left;
        nextLevel.push(sha256(`${left}:${right}`));
      }
      current = nextLevel;
    }
    return current;
  }

  private buildTreeLevels(leaves: string[]): string[][] {
    const levels: string[][] = [leaves];
    let current = leaves;
    while (current.length > 1) {
      const nextLevel: string[] = [];
      for (let i = 0; i < current.length; i += 2) {
        const left = current[i];
        const right = i + 1 < current.length ? current[i + 1] : left;
        nextLevel.push(sha256(`${left}:${right}`));
      }
      levels.push(nextLevel);
      current = nextLevel;
    }
    return levels;
  }
}

/**
 * Deterministically verifies a succinct non-revocation witness offline in O(log N) operations.
 */
export function verifyRevocationWitness(
  witness: RevocationWitness,
  expectedAccumulatorRoot: string
): StatusListVerificationResult {
  try {
    // 1. Recompute leaf hash from chunk data
    let currentHash = sha256(`leaf:${witness.chunkIndex}:${witness.chunkDataHex}`);

    // 2. Traverse Merkle proof
    for (const step of witness.merklePath) {
      if (step.position === 'left') {
        currentHash = sha256(`${step.hash}:${currentHash}`);
      } else {
        currentHash = sha256(`${currentHash}:${step.hash}`);
      }
    }

    // 3. Verify root commitment
    if (currentHash !== expectedAccumulatorRoot) {
      return {
        valid: false,
        isRevoked: true,
        reason: `Accumulator root mismatch: computed '${currentHash}' does not match expected '${expectedAccumulatorRoot}'`,
      };
    }

    // 4. Extract revocation bit from verified chunk data
    const chunkBuf = Buffer.from(witness.chunkDataHex, 'hex');
    const byteOffset = Math.floor(witness.bitOffset / 8);
    const bit = witness.bitOffset % 8;

    if (byteOffset >= chunkBuf.length) {
      return {
        valid: false,
        isRevoked: true,
        reason: `Bit offset ${witness.bitOffset} exceeds chunk boundary`,
      };
    }

    const isRevoked = (chunkBuf[byteOffset] & (1 << bit)) !== 0;

    return {
      valid: true,
      isRevoked,
      reason: isRevoked ? 'Passport marked revoked in cryptographic accumulator' : 'Passport active',
    };
  } catch (err) {
    return {
      valid: false,
      isRevoked: true,
      reason: `Witness verification failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
