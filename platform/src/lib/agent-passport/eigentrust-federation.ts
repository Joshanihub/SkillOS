/**
 * Cross-Consortium Dynamic Trust Federation & EigenTrust Scoring — Phase 31
 *
 * Implements decentralized peer-to-peer reputation aggregation using the EigenTrust algorithm.
 * Computes global trust vectors from local peer interaction matrices across sovereign consortiums.
 * Features Byzantine sybil resistance via pre-trusted seed consortium weighting and dynamic
 * capability attenuation (scaling autonomous spend caps and rate limits based on trust).
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

export interface ConsortiumPeerReview {
  reviewerConsortiumId: string;
  targetConsortiumId: string;
  successfulTransactions: number;
  failedOrEquivocatedTransactions: number;
}

export interface EigenTrustResult {
  epoch: number;
  consortiumIds: string[];
  globalTrustScores: Record<string, number>; // Normalized trust score [0.0, 1.0] sum = 1.0
  converged: boolean;
  iterations: number;
  computedAt: number;
  eigenTrustRoot: string;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

/**
 * Normalizes local peer reviews into a row-stochastic interaction matrix C.
 */
export function normalizeLocalTrustMatrix(
  consortiumIds: string[],
  reviews: ConsortiumPeerReview[]
): number[][] {
  const n = consortiumIds.length;
  const indexMap = new Map<string, number>();
  consortiumIds.forEach((id, idx) => indexMap.set(id, idx));

  // Initialize raw satisfaction matrix S[i][j] = max(0, success - fail)
  const S: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  for (const r of reviews) {
    const i = indexMap.get(r.reviewerConsortiumId);
    const j = indexMap.get(r.targetConsortiumId);
    if (i !== undefined && j !== undefined && i !== j) {
      const rawSatisfaction = Math.max(0, r.successfulTransactions - r.failedOrEquivocatedTransactions);
      S[i]![j] = rawSatisfaction;
    }
  }

  // Row normalize S into C: c_ij = s_ij / sum_k(s_ik)
  const C: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  for (let i = 0; i < n; i++) {
    const rowSum = S[i]!.reduce((acc, val) => acc + val, 0);
    if (rowSum > 0) {
      for (let j = 0; j < n; j++) {
        C[i]![j] = S[i]![j] / rowSum;
      }
    } else {
      // Uniform fallback if reviewer has no transaction data
      for (let j = 0; j < n; j++) {
        C[i]![j] = 1 / n;
      }
    }
  }

  return C;
}

/**
 * Computes global EigenTrust vector using power iteration with pre-trusted seed weighting.
 * t^{(k+1)} = (1 - a) * C^T * t^{(k)} + a * p
 */
export function computeEigenTrustVector(params: {
  consortiumIds: string[];
  normalizedMatrix: number[][];
  preTrustedSeeds: Record<string, number>; // p vector: e.g. { "consortium-root": 1.0 }
  alpha?: number; // Pre-trusted weight factor (typically 0.15)
  epsilon?: number; // Convergence delta threshold
  maxIterations?: number;
}): { globalTrust: number[]; converged: boolean; iterations: number } {
  const {
    consortiumIds,
    normalizedMatrix,
    preTrustedSeeds,
    alpha = 0.15,
    epsilon = 0.0001,
    maxIterations = 50,
  } = params;

  const n = consortiumIds.length;

  // Build pre-trusted vector p
  let p: number[] = consortiumIds.map(id => preTrustedSeeds[id] || 0);
  const pSum = p.reduce((acc, v) => acc + v, 0);
  if (pSum > 0) {
    p = p.map(v => v / pSum);
  } else {
    p = Array(n).fill(1 / n);
  }

  // Initialize trust vector t_0 = p
  let t = [...p];
  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < maxIterations; iter++) {
    iterations++;
    const nextT = Array(n).fill(0);

    // nextT = (1 - alpha) * C^T * t + alpha * p
    for (let j = 0; j < n; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        sum += normalizedMatrix[i]![j]! * t[i]!;
      }
      nextT[j] = (1 - alpha) * sum + alpha * p[j]!;
    }

    // Check convergence: L1 norm of (nextT - t) < epsilon
    let diff = 0;
    for (let k = 0; k < n; k++) {
      diff += Math.abs(nextT[k]! - t[k]!);
    }

    t = nextT;
    if (diff < epsilon) {
      converged = true;
      break;
    }
  }

  return { globalTrust: t, converged, iterations };
}

/**
 * Aggregates peer reviews and produces an attested EigenTrust epoch checkpoint.
 */
export async function calculateAndAttestEigenTrust(params: {
  epoch: number;
  consortiumIds: string[];
  reviews: ConsortiumPeerReview[];
  preTrustedSeeds: Record<string, number>;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<EigenTrustResult> {
  const { epoch, consortiumIds, reviews, preTrustedSeeds, notarySigner, pqcSigner } = params;

  const C = normalizeLocalTrustMatrix(consortiumIds, reviews);
  const { globalTrust, converged, iterations } = computeEigenTrustVector({
    consortiumIds,
    normalizedMatrix: C,
    preTrustedSeeds,
  });

  const globalTrustScores: Record<string, number> = {};
  consortiumIds.forEach((id, idx) => {
    globalTrustScores[id] = Number(globalTrust[idx]!.toFixed(6));
  });

  const eigenTrustRoot = createHash("sha256")
    .update(`EIGENTRUST|${epoch}|${JSON.stringify(globalTrustScores)}`)
    .digest("hex");

  const computedAt = Date.now();
  const canonicalPayload = JSON.stringify({
    epoch,
    consortiumCount: consortiumIds.length,
    globalTrustScores,
    eigenTrustRoot,
    computedAt,
  });

  const classicalSignatureHex = await signPayload(canonicalPayload, notarySigner.privateKey);

  let pqcSignatureHex: string | undefined = undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(canonicalPayload, pqcSigner.privateKeyHex, "ML-DSA-65");
  }

  return {
    epoch,
    consortiumIds,
    globalTrustScores,
    converged,
    iterations,
    computedAt,
    eigenTrustRoot,
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Attenuates an agent's autonomous spend cap based on the consortium's EigenTrust score.
 */
export function calculateTrustAttenuatedSpend(
  baseSpendLimitUsd: number,
  trustScore: number,
  minFloorRatio = 0.1
): number {
  // Trust multiplier scales linearly from minFloorRatio up to 1.0
  const normalized = Math.max(0, Math.min(1, trustScore));
  const multiplier = minFloorRatio + (1 - minFloorRatio) * normalized;
  return Math.round(baseSpendLimitUsd * multiplier);
}

// ── Compressed Sparse Row (CSR) & Scalable Sparse EigenTrust ───────────────
// Implements "The One Decision Requiring Revisit As The System Grows":
// Transitions dense N x N matrix multiplication to Compressed Sparse Row (CSR)
// streaming computation, reducing memory complexity from O(N^2) to O(|E|).

export interface CompressedSparseRowMatrix {
  numRows: number;
  numCols: number;
  values: number[];
  colIndices: number[];
  rowPointers: number[]; // length numRows + 1
  nonZeroCount: number;
}

/**
 * Encodes peer reviews directly into Compressed Sparse Row (CSR) format with O(|E|) memory.
 */
export function normalizeSparseTrustMatrix(
  consortiumIds: string[],
  reviews: ConsortiumPeerReview[]
): CompressedSparseRowMatrix {
  const n = consortiumIds.length;
  const indexMap = new Map<string, number>();
  consortiumIds.forEach((id, idx) => indexMap.set(id, idx));

  // 1. Group positive interactions by reviewer row
  const rowInteractions: Map<number, Map<number, number>> = new Map();
  for (let i = 0; i < n; i++) {
    rowInteractions.set(i, new Map());
  }

  for (const r of reviews) {
    const i = indexMap.get(r.reviewerConsortiumId);
    const j = indexMap.get(r.targetConsortiumId);
    if (i !== undefined && j !== undefined && i !== j) {
      const satisfaction = Math.max(0, r.successfulTransactions - r.failedOrEquivocatedTransactions);
      if (satisfaction > 0) {
        rowInteractions.get(i)!.set(j, satisfaction);
      }
    }
  }

  // 2. Build CSR arrays
  const values: number[] = [];
  const colIndices: number[] = [];
  const rowPointers: number[] = [0];

  for (let i = 0; i < n; i++) {
    const rowMap = rowInteractions.get(i)!;
    const rowSum = Array.from(rowMap.values()).reduce((acc, v) => acc + v, 0);

    if (rowSum > 0) {
      // Sort column indices for deterministic ordering
      const sortedCols = Array.from(rowMap.keys()).sort((a, b) => a - b);
      for (const col of sortedCols) {
        const normalizedVal = rowMap.get(col)! / rowSum;
        values.push(normalizedVal);
        colIndices.push(col);
      }
    }
    rowPointers.push(values.length);
  }

  return {
    numRows: n,
    numCols: n,
    values,
    colIndices,
    rowPointers,
    nonZeroCount: values.length,
  };
}

/**
 * Computes EigenTrust vector directly over CSR matrix in O(|E|) time per iteration.
 */
export function computeSparseEigenTrustVector(params: {
  consortiumIds: string[];
  sparseMatrix: CompressedSparseRowMatrix;
  preTrustedSeeds: Record<string, number>;
  alpha?: number;
  epsilon?: number;
  maxIterations?: number;
}): { globalTrust: number[]; converged: boolean; iterations: number } {
  const {
    consortiumIds,
    sparseMatrix,
    preTrustedSeeds,
    alpha = 0.15,
    epsilon = 0.0001,
    maxIterations = 200, // 3-cycles with damping 0.85 need ~113 iters for L1 < 1e-4
  } = params;

  const n = consortiumIds.length;

  // Build pre-trusted vector p
  let p: number[] = consortiumIds.map(id => preTrustedSeeds[id] || 0);
  const pSum = p.reduce((acc, v) => acc + v, 0);
  if (pSum > 0) {
    p = p.map(v => v / pSum);
  } else {
    p = Array(n).fill(1 / n);
  }

  let t = [...p];
  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < maxIterations; iter++) {
    iterations++;
    const nextT = Array(n).fill(0);

    // Compute C^T * t via CSR multiplication:
    // For each row i in C, and each entry (col, val), it contributes (val * t[i]) to nextT[col]
    for (let i = 0; i < n; i++) {
      const rowStart = sparseMatrix.rowPointers[i]!;
      const rowEnd = sparseMatrix.rowPointers[i + 1]!;
      const rowNonZero = rowEnd - rowStart;

      if (rowNonZero > 0) {
        for (let idx = rowStart; idx < rowEnd; idx++) {
          const col = sparseMatrix.colIndices[idx]!;
          const val = sparseMatrix.values[idx]!;
          nextT[col] += (1 - alpha) * val * t[i]!;
        }
      } else {
        // Uniform fallback for rows with zero outbound reviews: distribute t[i] / n uniformly
        const uniformContrib = ((1 - alpha) * t[i]!) / n;
        for (let j = 0; j < n; j++) {
          nextT[j] += uniformContrib;
        }
      }
    }

    // Add pre-trusted seed component alpha * p
    for (let j = 0; j < n; j++) {
      nextT[j] += alpha * p[j]!;
    }

    // Check convergence
    let diff = 0;
    for (let k = 0; k < n; k++) {
      diff += Math.abs(nextT[k]! - t[k]!);
    }

    t = nextT;
    if (diff < epsilon) {
      converged = true;
      break;
    }
  }

  return { globalTrust: t, converged, iterations };
}

