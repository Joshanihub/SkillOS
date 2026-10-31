/**
 * @skillos/agent-passport — BLS12-381 Threshold Group Signatures & Verifiable Secret Sharing (VSS)
 *
 * Implements Feldman Verifiable Secret Sharing (VSS) and threshold group signatures (t-of-n)
 * over the BLS12-381 pairing-friendly elliptic curve.
 *
 * Mathematical Invariants:
 * - Constant O(1) Verification: Any t-of-n subset of participants reconstructs a master
 *   group signature verified against a single 96-byte master group public key (PK_group)
 *   in a single algebraic pairing check: e(sigma_group, G2) == e(H(m), PK_group).
 * - Zero Transmitted Public Keys: The verification envelope contains NO public key array,
 *   reducing verification network payload from O(K * 96 bytes) to 0 extra bytes.
 * - Feldman VSS Integrity: Each participant can independently verify their secret share
 *   against public polynomial commitments before ever participating in a signing round.
 * - Lagrange Polynomial Interpolation: Lagrange coefficients in Fr are evaluated at x=0
 *   to reconstruct the exact group signature without reconstructing the master secret key.
 */

import { bls12_381 } from '@noble/curves/bls12-381.js';
import { extractSigningInput, normalizeKeyToHex } from './threshold-cosigner.js';
import { blsHashToCurve } from './bls-cosigner.js';
import type { BlsGroupThresholdEnvelope } from './types.js';

const bls = bls12_381.shortSignatures;
const Fr = bls12_381.fields.Fr;

export interface BlsParticipantShare {
  participantIndex: number; // 1-indexed (1 ... n)
  secretShare: Uint8Array;   // 32-byte Fr scalar
  secretShareHex: string;
  sharePublicKey: Uint8Array; // 96-byte G2 point
  sharePublicKeyHex: string;
  groupPublicKeyHex: string; // 96-byte master group public key
}

export interface BlsThresholdKeyPackage {
  threshold: number;
  totalParticipants: number;
  groupPublicKey: Uint8Array;
  groupPublicKeyHex: string;
  /** Feldman VSS commitments: C_j = a_j * G2 */
  commitmentsHex: string[];
  shares: BlsParticipantShare[];
  keyId: string;
  createdAt: Date;
}

/**
 * Generates a Feldman VSS polynomial and distributes verifiable secret shares
 * for a t-of-n threshold group.
 */
export function generateThresholdKeyPackage(
  threshold: number,
  totalParticipants: number,
  keyId = `dkg_${Date.now()}`
): BlsThresholdKeyPackage {
  if (threshold < 1) throw new Error('Threshold must be at least 1');
  if (totalParticipants < threshold) {
    throw new Error(`Total participants (${totalParticipants}) must be >= threshold (${threshold})`);
  }

  // 1. Generate random polynomial coefficients: f(x) = a0 + a1*x + ... + a_{t-1}*x^{t-1}
  const coefficients: bigint[] = [];
  const commitments: Uint8Array[] = [];

  for (let j = 0; j < threshold; j++) {
    const rawSecret = bls12_381.utils.randomSecretKey();
    const coeff = Fr.fromBytes(rawSecret);
    coefficients.push(coeff);

    // Commitment C_j = a_j * G2
    const commitPoint = bls.getPublicKey(Fr.toBytes(coeff));
    commitments.push(commitPoint.toBytes());
  }

  // Master group public key is C_0 = a_0 * G2
  const groupPublicKey = commitments[0];
  const groupPublicKeyHex = Buffer.from(groupPublicKey).toString('hex').toLowerCase();
  const commitmentsHex = commitments.map((c) => Buffer.from(c).toString('hex').toLowerCase());

  // 2. Evaluate polynomial shares for each participant i = 1 ... n
  const shares: BlsParticipantShare[] = [];

  for (let i = 1; i <= totalParticipants; i++) {
    const xBig = BigInt(i);
    let secretShare = coefficients[0];
    let xPow = xBig;

    for (let j = 1; j < threshold; j++) {
      const term = Fr.mul(coefficients[j], xPow);
      secretShare = Fr.add(secretShare, term);
      xPow = Fr.mul(xPow, xBig);
    }

    const shareBytes = Fr.toBytes(secretShare);
    const sharePkPoint = bls.getPublicKey(shareBytes);
    const sharePkBytes = sharePkPoint.toBytes();

    shares.push({
      participantIndex: i,
      secretShare: shareBytes,
      secretShareHex: Buffer.from(shareBytes).toString('hex').toLowerCase(),
      sharePublicKey: sharePkBytes,
      sharePublicKeyHex: Buffer.from(sharePkBytes).toString('hex').toLowerCase(),
      groupPublicKeyHex,
    });
  }

  return {
    threshold,
    totalParticipants,
    groupPublicKey,
    groupPublicKeyHex,
    commitmentsHex,
    shares,
    keyId,
    createdAt: new Date(),
  };
}

/**
 * Verifies a participant's secret share against the Feldman VSS commitments:
 * s_i * G2 == sum_{j=0}^{t-1} (i^j * C_j)
 */
export function verifyParticipantShare(
  share: BlsParticipantShare,
  commitmentsHex: string[]
): boolean {
  try {
    const i = BigInt(share.participantIndex);
    const secret = Fr.fromBytes(share.secretShare);
    const actualPk = bls.getPublicKey(Fr.toBytes(secret));

    // Compute expected public key from commitments: sum_{j=0}^{t-1} i^j * C_j
    let expectedPk: any = null;
    let xPow = 1n;

    for (let j = 0; j < commitmentsHex.length; j++) {
      const commitPoint = bls12_381.G2.Point.fromHex(commitmentsHex[j]);
      const scaledCommit = commitPoint.multiply(xPow);
      expectedPk = expectedPk === null ? scaledCommit : expectedPk.add(scaledCommit);
      xPow = Fr.mul(xPow, i);
    }

    return expectedPk !== null && expectedPk.equals(actualPk);
  } catch {
    return false;
  }
}

/**
 * Signs a message using a participant's threshold share.
 * Produces a 48-byte G1 partial signature.
 */
export function signThresholdShare(
  message: Uint8Array | string,
  share: BlsParticipantShare
): Uint8Array {
  const hMsg = blsHashToCurve(message);
  const sigPoint = bls.sign(hMsg, share.secretShare);
  return sigPoint.toBytes();
}

/**
 * Computes Lagrange interpolation basis coefficients at x = 0:
 * lambda_i = prod_{j in S, j != i} (-j / (i - j)) mod r
 */
export function computeLagrangeCoefficients(
  indices: number[]
): Map<number, bigint> {
  const coeffs = new Map<number, bigint>();

  for (let i = 0; i < indices.length; i++) {
    const xi = BigInt(indices[i]);
    let num = 1n;
    let den = 1n;

    for (let j = 0; j < indices.length; j++) {
      if (i === j) continue;
      const xj = BigInt(indices[j]);
      num = Fr.mul(num, Fr.neg(xj));
      den = Fr.mul(den, Fr.sub(xi, xj));
    }

    const lambda = Fr.div(num, den);
    coeffs.set(indices[i], lambda);
  }

  return coeffs;
}

/**
 * Reconstructs a master group signature from t participant share signatures
 * using Lagrange interpolation in the G1 exponent.
 */
export function reconstructGroupSignature(
  shares: Array<{ participantIndex: number; signature: Uint8Array | string }>
): Uint8Array {
  if (shares.length === 0) {
    throw new Error('Cannot reconstruct group signature from empty shares');
  }

  // Deduplicate participant indices
  const uniqueMap = new Map<number, Uint8Array>();
  for (const s of shares) {
    if (!uniqueMap.has(s.participantIndex)) {
      const sigBytes = typeof s.signature === 'string' ? Buffer.from(s.signature, 'hex') : s.signature;
      uniqueMap.set(s.participantIndex, sigBytes);
    }
  }

  const indices = Array.from(uniqueMap.keys());
  const lagrangeMap = computeLagrangeCoefficients(indices);

  let groupSigPoint: any = null;

  for (const [index, sigBytes] of uniqueMap.entries()) {
    const lambda = lagrangeMap.get(index)!;
    // Decode G1 signature point
    const sigPoint = bls12_381.G1.Point.fromBytes(sigBytes);
    const weightedPoint = sigPoint.multiply(lambda);

    groupSigPoint = groupSigPoint === null ? weightedPoint : groupSigPoint.add(weightedPoint);
  }

  return groupSigPoint.toBytes();
}

/**
 * Verifies a master group signature against the single 96-byte master group public key:
 * e(sigma_group, G2) == e(H(m), PK_group)
 * Runs in constant O(1) time with 0 extra public keys transmitted.
 */
export function verifyGroupSignature(
  groupSignature: Uint8Array | string,
  tokenOrMessage: string | Uint8Array,
  groupPublicKeyHex: string
): boolean {
  try {
    const rawSig = typeof groupSignature === 'string' ? Buffer.from(groupSignature, 'hex') : groupSignature;
    const signingInput = typeof tokenOrMessage === 'string' && tokenOrMessage.split('.').length === 3
      ? extractSigningInput(tokenOrMessage)
      : tokenOrMessage;

    const hMsg = blsHashToCurve(signingInput);
    const groupPkBytes = Buffer.from(normalizeKeyToHex(groupPublicKeyHex), 'hex');

    return bls.verify(rawSig, hMsg, groupPkBytes);
  } catch {
    return false;
  }
}

/**
 * Accumulates participant share signatures and reconstructs the constant 48-byte
 * master group signature envelope.
 */
export class BlsDkgQuorumBuilder {
  private readonly token: string;
  private readonly threshold: number;
  private readonly groupPublicKeyHex: string;
  private readonly signatures: Map<number, Uint8Array> = new Map();

  constructor(token: string, threshold: number, groupPublicKeyHex: string) {
    this.token = token;
    this.threshold = threshold;
    this.groupPublicKeyHex = normalizeKeyToHex(groupPublicKeyHex);
  }

  /**
   * Adds a participant's share signature.
   */
  public addShareSignature(
    participantIndex: number,
    signature: Uint8Array | string
  ): boolean {
    if (participantIndex < 1) return false;
    const rawSig = typeof signature === 'string' ? Buffer.from(signature, 'hex') : signature;

    this.signatures.set(participantIndex, rawSig);
    return true;
  }

  /**
   * Signs using a participant share directly and adds to accumulator.
   */
  public cosign(share: BlsParticipantShare): boolean {
    const signingInput = extractSigningInput(this.token);
    const sig = signThresholdShare(signingInput, share);
    return this.addShareSignature(share.participantIndex, sig);
  }

  /**
   * Checks if accumulated shares meet threshold quorum.
   */
  public isComplete(): boolean {
    return this.signatures.size >= this.threshold;
  }

  /**
   * Reconstructs the constant 48-byte group signature.
   */
  public buildEnvelope(): BlsGroupThresholdEnvelope {
    if (!this.isComplete()) {
      throw new Error(
        `Cannot build group threshold envelope: received ${this.signatures.size} shares, minimum required is ${this.threshold}`
      );
    }

    const shareArray = Array.from(this.signatures.entries()).map(([participantIndex, signature]) => ({
      participantIndex,
      signature,
    }));

    const reconstructedSig = reconstructGroupSignature(shareArray);
    const groupSigHex = Buffer.from(reconstructedSig).toString('hex').toLowerCase();

    // Verify reconstructed signature against group public key before emitting
    const valid = verifyGroupSignature(groupSigHex, this.token, this.groupPublicKeyHex);
    if (!valid) {
      throw new Error('Reconstructed group signature failed cryptographic verification against group public key');
    }

    return {
      scheme: 'bls12-381-dkg',
      groupSignature: groupSigHex,
      groupPublicKey: this.groupPublicKeyHex,
      participatingIndices: Array.from(this.signatures.keys()),
      signedAt: new Date().toISOString(),
    };
  }
}
