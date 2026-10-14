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
