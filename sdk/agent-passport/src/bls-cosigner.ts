/**
 * @skillos/agent-passport — BLS12-381 Aggregated Multi-Signatures
 *
 * Implements constant-size cryptographic signature aggregation (BLS12-381 short signatures)
 * for massive autonomous agent swarms and distributed consensus quorums.
 *
 * Mathematical Invariants:
 * - Signature Compression: K independent co-signatures compress into a single 48-byte G1 point
 *   regardless of swarm size (O(1) signature payload vs O(K * 64 bytes) in Ed25519 vectors).
 * - Single Pairing Verification: Aggregated signatures are verified in a single algebraic pairing check:
 *   e(sigma_agg, G2) == e(H(m), PK_agg), where PK_agg = sum(PK_i).
 * - Anti-Replay: Co-signatures bind directly to the canonical JWT signing input (${header}.${payload}).
 * - Sybil Resistance & Rogue-Key Mitigation: Co-signers are checked against pre-authorized public key
 *   sets and deduplicated before public key aggregation.
 */

import { bls12_381 } from '@noble/curves/bls12-381.js';
import { extractSigningInput, normalizeKeyToHex } from './threshold-cosigner.js';
import type { BlsAggregateSignature } from './types.js';

const bls = bls12_381.shortSignatures;

export interface BlsKeyPair {
  /** 32-byte secret key scalar */
  secretKey: Uint8Array;
  /** 96-byte G2 public key */
  publicKey: Uint8Array;
  publicKeyHex: string;
  keyId: string;
  createdAt: Date;
}

export interface BlsQuorumRequirement {
  threshold: number;
  approverPublicKeys: string[];
}

export interface BlsQuorumEvaluationResult {
  valid: boolean;
  threshold: number;
  verifiedCount: number;
  verifiedSigners: string[];
  reason?: string;
}

/**
 * Generates a random BLS12-381 keypair for an agent or governance approver.
 */
export function generateBlsKeyPair(keyId = `bls_${Date.now()}`): BlsKeyPair {
  const secretKey = bls12_381.utils.randomSecretKey();
  const pubPoint = bls.getPublicKey(secretKey);
  const publicKey = pubPoint.toBytes();
  const publicKeyHex = Buffer.from(publicKey).toString('hex').toLowerCase();

  return {
    secretKey,
    publicKey,
    publicKeyHex,
    keyId,
    createdAt: new Date(),
  };
}

/**
 * Hashes an arbitrary message into a G1 curve point using the BLS standard hash-to-curve algorithm.
 */
export function blsHashToCurve(message: Uint8Array | string) {
  const bytes = typeof message === 'string' ? Buffer.from(message, 'utf8') : message;
  return bls.hash(bytes);
}

/**
 * Signs a message with a BLS12-381 private key.
 * Produces a 48-byte G1 signature point.
 */
export function signBls(
  message: Uint8Array | string,
  secretKey: Uint8Array | string
): Uint8Array {
  const sec = typeof secretKey === 'string' ? Buffer.from(secretKey, 'hex') : secretKey;
  const hMsg = blsHashToCurve(message);
  const sigPoint = bls.sign(hMsg, sec);
  return sigPoint.toBytes();
}

/**
 * Aggregates multiple BLS12-381 G1 signatures into a single constant 48-byte signature.
 */
export function aggregateBlsSignatures(
  signatures: (Uint8Array | string)[]
): Uint8Array {
  if (signatures.length === 0) {
    throw new Error('Cannot aggregate an empty set of signatures');
  }
  const rawSigs = signatures.map((s) => (typeof s === 'string' ? Buffer.from(s, 'hex') : s));
  const aggPoint = bls.aggregateSignatures(rawSigs);
  return aggPoint.toBytes();
}

/**
 * Aggregates multiple BLS12-381 G2 public keys into a single 96-byte aggregate public key.
 */
export function aggregateBlsPublicKeys(
  publicKeys: (Uint8Array | string)[]
): Uint8Array {
  if (publicKeys.length === 0) {
    throw new Error('Cannot aggregate an empty set of public keys');
  }
  const rawKeys = publicKeys.map((k) => (typeof k === 'string' ? Buffer.from(k, 'hex') : k));
  const aggPoint = bls.aggregatePublicKeys(rawKeys);
  return aggPoint.toBytes();
}

/**
 * Verifies a single or aggregated BLS12-381 signature against an aggregate public key.
 */
export function verifyBlsAggregate(
  aggregateSignature: Uint8Array | string,
  message: Uint8Array | string,
  participatingPublicKeys: (Uint8Array | string)[]
): boolean {
  try {
    if (participatingPublicKeys.length === 0) return false;
    const rawSig = typeof aggregateSignature === 'string' ? Buffer.from(aggregateSignature, 'hex') : aggregateSignature;
    const aggPk = aggregateBlsPublicKeys(participatingPublicKeys);
    const hMsg = blsHashToCurve(message);

    return bls.verify(rawSig, hMsg, aggPk);
  } catch {
    return false;
  }
}

/**
 * Evaluates whether a BLS aggregate signature satisfies the required threshold quorum.
 */
export function evaluateBlsQuorum(
  token: string,
  requirement: BlsQuorumRequirement,
  blsAggregate: BlsAggregateSignature
): BlsQuorumEvaluationResult {
  const { threshold, approverPublicKeys } = requirement;

  if (threshold <= 0) {
    return {
      valid: true,
      threshold,
      verifiedCount: 0,
      verifiedSigners: [],
      reason: 'No threshold approval required (threshold <= 0)',
    };
  }

  const allowedSet = new Set(
    approverPublicKeys.map((pk) => normalizeKeyToHex(pk))
  );

  // Deduplicate participating signers (Sybil resistance)
  const participatingSigners = Array.from(
    new Set(blsAggregate.signerPublicKeys.map((pk) => normalizeKeyToHex(pk)))
  );

  // Validate that all participating signers are authorized
  for (const signer of participatingSigners) {
    if (!allowedSet.has(signer)) {
      return {
        valid: false,
        threshold,
        verifiedCount: 0,
        verifiedSigners: [],
        reason: `Signer ${signer} is not an authorized threshold approver`,
      };
    }
  }

  const count = participatingSigners.length;
  if (count < threshold) {
    return {
      valid: false,
      threshold,
      verifiedCount: count,
      verifiedSigners: participatingSigners,
      reason: `Threshold quorum failed: received ${count} participating signers, minimum required is ${threshold}`,
    };
  }

  // Cryptographically verify the aggregated signature against the aggregated participating public keys
  const signingInput = extractSigningInput(token);
  const isValid = verifyBlsAggregate(
    blsAggregate.aggregateSignature,
    signingInput,
    participatingSigners
  );

  if (!isValid) {
    return {
      valid: false,
      threshold,
      verifiedCount: 0,
      verifiedSigners: [],
      reason: 'BLS aggregate signature cryptographic verification failed: pairing mismatch or corrupted signature',
    };
  }

  return {
    valid: true,
    threshold,
    verifiedCount: count,
    verifiedSigners: participatingSigners,
    reason: `BLS Quorum satisfied: ${count} of ${threshold} required signatures verified in single pairing check`,
  };
}

/**
 * Accumulates individual BLS signatures from distributed agents and compresses them
 * into a single constant 48-byte aggregate signature envelope.
 */
export class BlsThresholdQuorumBuilder {
  private readonly token: string;
  private readonly requirement: BlsQuorumRequirement;
  private readonly signatures: Map<string, Uint8Array> = new Map();

  constructor(token: string, requirement: BlsQuorumRequirement) {
    this.token = token;
    this.requirement = requirement;
  }

  /**
   * Adds an individual signer's BLS signature to the builder.
   */
  public addSignature(publicKeyHex: string, signature: Uint8Array | string): boolean {
    const normKey = normalizeKeyToHex(publicKeyHex);
    const allowed = this.requirement.approverPublicKeys.some(
      (pk) => normalizeKeyToHex(pk) === normKey
    );

    if (!allowed) {
      return false;
    }

    const rawSig = typeof signature === 'string' ? Buffer.from(signature, 'hex') : signature;

    // Verify individual signature before storing
    const signingInput = extractSigningInput(this.token);
    const hMsg = blsHashToCurve(signingInput);
    try {
      const valid = bls.verify(rawSig, hMsg, Buffer.from(normKey, 'hex'));
      if (!valid) return false;
    } catch {
      return false;
    }

    this.signatures.set(normKey, rawSig);
    return true;
  }

  /**
   * Signs using a BlsKeyPair directly and adds to the accumulator.
   */
  public cosign(keyPair: BlsKeyPair): boolean {
    const signingInput = extractSigningInput(this.token);
    const sig = signBls(signingInput, keyPair.secretKey);
    return this.addSignature(keyPair.publicKeyHex, sig);
  }

  /**
   * Checks if current unique signature count meets quorum threshold.
   */
  public isComplete(): boolean {
    return this.signatures.size >= this.requirement.threshold;
  }

  /**
   * Aggregates all accumulated signatures into a single 48-byte BLS aggregate signature.
   */
  public buildAggregate(): BlsAggregateSignature {
    if (!this.isComplete()) {
      throw new Error(
        `Cannot build BLS aggregate: received ${this.signatures.size} signatures, requires ${this.requirement.threshold}`
      );
    }

    const signers = Array.from(this.signatures.keys());
    const sigList = Array.from(this.signatures.values());

    const aggSig = aggregateBlsSignatures(sigList);

    return {
      scheme: 'bls12-381',
      aggregateSignature: Buffer.from(aggSig).toString('hex'),
      signerPublicKeys: signers,
      signedAt: new Date().toISOString(),
    };
  }
}
