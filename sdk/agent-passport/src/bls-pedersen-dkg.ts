/**
 * @skillos/agent-passport — Dealerless Non-Interactive Distributed Key Generation
 * (Pedersen DKG / FROST-BLS) over BLS12-381
 *
 * Implements decentralized, non-interactive threshold key generation (t-of-n)
 * without a trusted dealer. Every participant acts as an independent contributor,
 * generating a private degree-(t-1) polynomial. No single participant or coordinator
 * ever observes, generates, or possesses the master group secret key.
 *
 * Mathematical Invariants:
 * 1. Zero Trusted Dealer: The master group secret key S = sum_{k=1}^n a_{k0} is never
 *    computed or held by any party. It exists only implicitly distributed as the sum
 *    of individual sub-shares.
 * 2. Public Commitment Verification: Each participant k broadcasts public commitments
 *    C_{kj} = a_{kj} * G2. Any participant i verifies incoming sub-shares via:
 *    s_{ki} * G2 == sum_{j=0}^{t-1} i^j * C_{kj}
 * 3. Additive Group Key Derivation: The master group public key PK_group is the direct sum
 *    of degree-0 commitments across all n honest participants:
 *    PK_group = sum_{k=1}^n C_{k0} = (sum_{k=1}^n a_{k0}) * G2
 * 4. Consolidated Participant Share: Participant i's secret share is the sum of sub-shares:
 *    s_i = sum_{k=1}^n s_{ki} mod r
 *    corresponding to the master polynomial F(x) = sum_{k=1}^n f_k(x) at x = i.
 * 5. Constant O(1) Verification: Any t-of-n subset reconstructs the master group signature
 *    via Lagrange interpolation in G1 exponent. The resulting 48-byte signature is verified
 *    in a single pairing check: e(sigma_group, G2) == e(H(m), PK_group).
 */

import { bls12_381 } from '@noble/curves/bls12-381.js';
import { extractSigningInput, normalizeKeyToHex } from './threshold-cosigner.js';
import { blsHashToCurve } from './bls-cosigner.js';
import { computeLagrangeCoefficients } from './bls-dkg-threshold.js';
import type { BlsGroupThresholdEnvelope } from './types.js';

const bls = bls12_381.shortSignatures;
const Fr = bls12_381.fields.Fr;

export interface PedersenRound1Output {
  participantIndex: number;
  commitmentsHex: string[]; // C_{kj} = a_{kj} * G2, length t
  publicKeyHex: string;     // C_{k0} = a_{k0} * G2
}

export interface PedersenRound2Share {
  fromIndex: number;
  toIndex: number;
  subShareHex: string; // 32-byte scalar s_{ki} = f_k(i) mod r
}

export interface PedersenFinalShare {
  participantIndex: number;
  secretShare: Uint8Array;
  secretShareHex: string;
  sharePublicKeyHex: string;
  groupPublicKeyHex: string;
}

export interface PedersenDkgResult {
  threshold: number;
  totalParticipants: number;
  groupPublicKeyHex: string;
  finalShares: PedersenFinalShare[];
}

/**
 * State machine for a single participant in the dealerless Pedersen DKG protocol.
 */
export class PedersenDkgParticipant {
  public readonly index: number;
  public readonly threshold: number;
  public readonly totalParticipants: number;

  private coefficients: bigint[] = [];
  private commitments: Uint8Array[] = [];
  private commitmentsHex: string[] = [];
  private isRound1Complete = false;

  constructor(index: number, threshold: number, totalParticipants: number) {
    if (index < 1 || index > totalParticipants) {
      throw new Error(`Participant index must be between 1 and ${totalParticipants}`);
    }
    if (threshold < 1 || threshold > totalParticipants) {
      throw new Error(`Threshold must satisfy 1 <= t <= n (${totalParticipants})`);
    }

    this.index = index;
    this.threshold = threshold;
    this.totalParticipants = totalParticipants;
  }

  /**
   * Round 1: Generates random degree-(t-1) polynomial and computes public commitments.
   * f_k(x) = sum_{j=0}^{t-1} a_{kj} * x^j mod r
   * C_{kj} = a_{kj} * G2
   */
  public round1Init(): PedersenRound1Output {
    this.coefficients = [];
    this.commitments = [];
    this.commitmentsHex = [];

    for (let j = 0; j < this.threshold; j++) {
      const rawSecret = bls12_381.utils.randomSecretKey();
      const coeff = Fr.fromBytes(rawSecret);
      this.coefficients.push(coeff);

      const commitPoint = bls.getPublicKey(Fr.toBytes(coeff));
      const commitBytes = commitPoint.toBytes();
      this.commitments.push(commitBytes);
      this.commitmentsHex.push(Buffer.from(commitBytes).toString('hex').toLowerCase());
    }

    this.isRound1Complete = true;

    return {
      participantIndex: this.index,
      commitmentsHex: this.commitmentsHex,
      publicKeyHex: this.commitmentsHex[0],
    };
  }

  /**
   * Round 2 (Part A): Evaluates secret sub-shares for each participant i = 1 ... n.
   * s_{ki} = f_k(i) mod r
   */
  public round2GenerateSubShares(): PedersenRound2Share[] {
    if (!this.isRound1Complete) {
      throw new Error('Round 1 must be completed before generating sub-shares');
    }

    const shares: PedersenRound2Share[] = [];

    for (let i = 1; i <= this.totalParticipants; i++) {
      const xBig = BigInt(i);
      let subShare = this.coefficients[0];
      let xPow = xBig;

      for (let j = 1; j < this.threshold; j++) {
        const term = Fr.mul(this.coefficients[j], xPow);
        subShare = Fr.add(subShare, term);
        xPow = Fr.mul(xPow, xBig);
      }

      const shareBytes = Fr.toBytes(subShare);
      shares.push({
        fromIndex: this.index,
        toIndex: i,
        subShareHex: Buffer.from(shareBytes).toString('hex').toLowerCase(),
      });
    }

    return shares;
  }

  /**
   * Round 2 (Part B): Verifies incoming sub-shares from peers against their public commitments,
   * sums the verified sub-shares, and computes the master group public key.
   * s_i = sum_{k=1}^n s_{ki} mod r
   * PK_group = sum_{k=1}^n C_{k0}
   */
  public round2VerifyAndAggregate(
    incomingShares: PedersenRound2Share[],
    peerCommitments: Map<number, string[]>
  ): PedersenFinalShare {
    if (!this.isRound1Complete) {
      throw new Error('Round 1 must be completed before aggregating sub-shares');
    }

    // Verify we have commitments from all participants
    for (let k = 1; k <= this.totalParticipants; k++) {
      if (!peerCommitments.has(k)) {
        throw new Error(`Missing commitments for participant ${k}`);
      }
      const commits = peerCommitments.get(k)!;
      if (commits.length !== this.threshold) {
        throw new Error(`Participant ${k} provided ${commits.length} commitments; expected ${this.threshold}`);
      }
    }

    // Map incoming shares by sender
    const sharesBySender = new Map<number, Uint8Array>();
    for (const s of incomingShares) {
      if (s.toIndex !== this.index) continue;
      sharesBySender.set(s.fromIndex, Buffer.from(s.subShareHex, 'hex'));
    }

    // Ensure we have a share from every participant k = 1 ... n
    for (let k = 1; k <= this.totalParticipants; k++) {
      if (!sharesBySender.has(k)) {
        throw new Error(`Participant ${this.index} missing sub-share from participant ${k}`);
      }
    }

    // Verify each incoming sub-share against peer's commitments:
    // s_{ki} * G2 == sum_{j=0}^{t-1} i^j * C_{kj}
    const myIndexBig = BigInt(this.index);

    for (let k = 1; k <= this.totalParticipants; k++) {
      const shareBytes = sharesBySender.get(k)!;
      const shareScalar = Fr.fromBytes(shareBytes);
      const actualSharePk = bls.getPublicKey(Fr.toBytes(shareScalar));

      const commits = peerCommitments.get(k)!;
      let expectedPk: any = null;
      let xPow = 1n;

      for (let j = 0; j < commits.length; j++) {
        const commitPoint = bls12_381.G2.Point.fromHex(commits[j]);
        const scaled = commitPoint.multiply(xPow);
        expectedPk = expectedPk === null ? scaled : expectedPk.add(scaled);
        xPow = Fr.mul(xPow, myIndexBig);
      }

      if (expectedPk === null || !expectedPk.equals(actualSharePk)) {
        throw new Error(`Sub-share from participant ${k} failed Feldman VSS verification on participant ${this.index}`);
      }
    }

    // Sum private sub-shares: s_i = sum_{k=1}^n s_{ki} mod r
    let finalShareScalar = 0n;
    for (let k = 1; k <= this.totalParticipants; k++) {
      const shareBytes = sharesBySender.get(k)!;
      const shareScalar = Fr.fromBytes(shareBytes);
      finalShareScalar = Fr.add(finalShareScalar, shareScalar);
    }

    // Compute master group public key: PK_group = sum_{k=1}^n C_{k0}
    let groupPkPoint: any = null;
    for (let k = 1; k <= this.totalParticipants; k++) {
      const c0Hex = peerCommitments.get(k)![0];
      const c0Point = bls12_381.G2.Point.fromHex(c0Hex);
      groupPkPoint = groupPkPoint === null ? c0Point : groupPkPoint.add(c0Point);
    }

    const groupPkBytes = groupPkPoint.toBytes();
    const groupPublicKeyHex = Buffer.from(groupPkBytes).toString('hex').toLowerCase();

    const finalShareBytes = Fr.toBytes(finalShareScalar);
    const myPkPoint = bls.getPublicKey(finalShareBytes);
    const myPkBytes = myPkPoint.toBytes();

    return {
      participantIndex: this.index,
      secretShare: finalShareBytes,
      secretShareHex: Buffer.from(finalShareBytes).toString('hex').toLowerCase(),
      sharePublicKeyHex: Buffer.from(myPkBytes).toString('hex').toLowerCase(),
      groupPublicKeyHex,
    };
  }
}

/**
 * Executes a complete, simulated peer-to-peer dealerless Pedersen DKG ceremony.
 */
export function runPedersenDkgCeremony(
  threshold: number,
  totalParticipants: number
): PedersenDkgResult {
  if (threshold < 1) throw new Error('Threshold must be at least 1');
  if (totalParticipants < threshold) {
    throw new Error(`Total participants (${totalParticipants}) must be >= threshold (${threshold})`);
  }

  // 1. Initialize participants
  const participants: PedersenDkgParticipant[] = [];
  for (let i = 1; i <= totalParticipants; i++) {
    participants.push(new PedersenDkgParticipant(i, threshold, totalParticipants));
  }

  // 2. Round 1: Broadcast commitments
  const peerCommitments = new Map<number, string[]>();
  for (const p of participants) {
    const r1 = p.round1Init();
    peerCommitments.set(r1.participantIndex, r1.commitmentsHex);
  }

  // 3. Round 2: Distribute sub-shares peer-to-peer
  const allSubShares: PedersenRound2Share[] = [];
  for (const p of participants) {
    const shares = p.round2GenerateSubShares();
    allSubShares.push(...shares);
  }

  // 4. Round 3: Each participant verifies and aggregates their consolidated share
  const finalShares: PedersenFinalShare[] = [];
  for (const p of participants) {
    const incoming = allSubShares.filter((s) => s.toIndex === p.index);
    const finalShare = p.round2VerifyAndAggregate(incoming, peerCommitments);
    finalShares.push(finalShare);
  }

  const groupPublicKeyHex = finalShares[0].groupPublicKeyHex;

  return {
    threshold,
    totalParticipants,
    groupPublicKeyHex,
    finalShares,
  };
}

/**
 * Signs a message using a participant's dealerless Pedersen DKG share.
 */
export function signPedersenThresholdShare(
  message: Uint8Array | string,
  share: PedersenFinalShare
): Uint8Array {
  const hMsg = blsHashToCurve(message);
  const sigPoint = bls.sign(hMsg, share.secretShare);
  return sigPoint.toBytes();
}

/**
 * Reconstructs a master group signature from t participant partial signatures
 * using Lagrange interpolation in G1.
 */
export function reconstructPedersenGroupSignature(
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
    const sigPoint = bls12_381.G1.Point.fromBytes(sigBytes);
    const scaled = sigPoint.multiply(lambda);
    groupSigPoint = groupSigPoint === null ? scaled : groupSigPoint.add(scaled);
  }

  return groupSigPoint.toBytes();
}

/**
 * Verifies a dealerless Pedersen DKG group signature against the single master group public key:
 * e(sigma_group, G2) == e(H(m), PK_group)
 * Constant O(1) time with 0 extra public keys transmitted.
 */
export function verifyPedersenGroupSignature(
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
 * Builder for accumulating dealerless Pedersen DKG partial signatures.
 */
export class PedersenDkgQuorumBuilder {
  private readonly token: string;
  private readonly threshold: number;
  private readonly groupPublicKeyHex: string;
  private readonly signatures: Map<number, Uint8Array> = new Map();

  constructor(token: string, threshold: number, groupPublicKeyHex: string) {
    this.token = token;
    this.threshold = threshold;
    this.groupPublicKeyHex = normalizeKeyToHex(groupPublicKeyHex);
  }

  public addShareSignature(
    participantIndex: number,
    signature: Uint8Array | string
  ): this {
    const rawSig = typeof signature === 'string' ? Buffer.from(signature, 'hex') : signature;
    if (rawSig.length !== 48) {
      throw new Error(`Invalid BLS signature length: expected 48 bytes, got ${rawSig.length}`);
    }
    this.signatures.set(participantIndex, rawSig);
    return this;
  }

  public isQuorumSatisfied(): boolean {
    return this.signatures.size >= this.threshold;
  }

  public getSignerCount(): number {
    return this.signatures.size;
  }

  public buildEnvelope(): BlsGroupThresholdEnvelope {
    if (!this.isQuorumSatisfied()) {
      throw new Error(
        `Threshold quorum not met: have ${this.signatures.size} valid shares, need ${this.threshold}`
      );
    }

    const sharesToUse = Array.from(this.signatures.entries())
      .slice(0, this.threshold)
      .map(([participantIndex, signature]) => ({ participantIndex, signature }));

    const groupSignature = reconstructPedersenGroupSignature(sharesToUse);
    const groupSignatureHex = Buffer.from(groupSignature).toString('hex');
    const participantIndices = sharesToUse.map((s) => s.participantIndex);

    const valid = verifyPedersenGroupSignature(
      groupSignature,
      this.token,
      this.groupPublicKeyHex
    );

    if (!valid) {
      throw new Error('Reconstructed dealerless Pedersen group signature failed cryptographic verification');
    }

    return {
      token: this.token,
      groupSignatureHex,
      groupPublicKeyHex: this.groupPublicKeyHex,
      threshold: this.threshold,
      participantIndices,
      scheme: 'bls12-381-pedersen-dkg',
    };
  }
}
