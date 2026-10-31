/**
 * @skillos/agent-passport — Multi-Agent Threshold Co-Signer & Quorum Verification
 *
 * Implements decentralized, asynchronous multi-signature thresholds (t-of-n)
 * for autonomous agent swarms and enterprise governance gates.
 *
 * Invariants:
 * - Anti-Replay: Co-signatures bind directly to the canonical JWT signing input (${header}.${payload}).
 * - Sybil Resistance: Deduplicates co-signers by canonical public key; repeated signatures by the same key count once.
 * - Strict Quorum: Fails closed unless at least `threshold` authorized, cryptographically verified signatures are present.
 * - Hardware-Agnostic: Co-signers may be SoftwareMemorySigner or HardwareTpmPkcs11Signer.
 */

import { verifyRaw } from './crypto.js';
import type { KeySigner } from './hardware-signer.js';
import type {
  ThresholdSignature,
  ThresholdPassportEnvelope,
} from './types.js';

export interface QuorumRequirement {
  threshold: number;
  approverPublicKeys: string[];
}

export interface QuorumEvaluationResult {
  valid: boolean;
  threshold: number;
  verifiedCount: number;
  verifiedSigners: string[];
  reason?: string;
}

/**
 * Normalizes a public key representation (hex, Uint8Array, Buffer, or serialized object) to lowercase hex.
 */
export function normalizeKeyToHex(key: unknown): string {
  if (typeof key === 'string') {
    return key.toLowerCase().replace(/^0x/, '');
  }
  if (key instanceof Uint8Array || Buffer.isBuffer(key)) {
    return Buffer.from(key).toString('hex').toLowerCase();
  }
  if (key && typeof key === 'object') {
    const values = Array.isArray(key) ? key : Object.values(key);
    return Buffer.from(values as number[]).toString('hex').toLowerCase();
  }
  return String(key).toLowerCase();
}

/**
 * Extracts the canonical JWT signing input string (${header}.${payload}) from a token.
 */
export function extractSigningInput(token: string): string {
  const parts = token.trim().split('.');
  if (parts.length < 2) {
    throw new Error('Malformed token: expected at least header and payload segments');
  }
  return `${parts[0]}.${parts[1]}`;
}

/**
 * Asynchronously co-signs a passport token using a KeySigner (software or hardware HSM/TPM).
 */
export async function cosignPassport(
  token: string,
  signer: KeySigner,
  options: { keyId?: string } = {}
): Promise<ThresholdSignature> {
  const signingInput = extractSigningInput(token);
  const dataToSign = Buffer.from(signingInput, 'utf8');

  const signature = await signer.sign(dataToSign);
  const signerPublicKey = await signer.getPublicKey();

  return {
    signerPublicKey: normalizeKeyToHex(signerPublicKey),
    signature,
    signedAt: new Date().toISOString(),
    keyId: options.keyId ?? signer.keyId,
  };
}

/**
 * Verifies a single co-signature against the token's signing input.
 */
export function verifyThresholdSignature(
  token: string,
  coSig: ThresholdSignature
): boolean {
  try {
    const signingInput = extractSigningInput(token);
    const pubKeyHex = normalizeKeyToHex(coSig.signerPublicKey);
    return verifyRaw(signingInput, coSig.signature, pubKeyHex);
  } catch {
    return false;
  }
}

/**
 * Evaluates whether a collection of co-signatures satisfies the required threshold quorum.
 */
export function evaluateThresholdQuorum(
  token: string,
  requirement: QuorumRequirement,
  signatures: ThresholdSignature[]
): QuorumEvaluationResult {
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

  const verifiedSigners = new Set<string>();

  for (const sig of signatures) {
    const normKey = normalizeKeyToHex(sig.signerPublicKey);

    // Skip duplicate signatures from the same signer (Sybil resistance)
    if (verifiedSigners.has(normKey)) {
      continue;
    }

    // Check if signer is an authorized approver
    if (!allowedSet.has(normKey)) {
      continue;
    }

    // Verify cryptographic signature over the token
    if (verifyThresholdSignature(token, sig)) {
      verifiedSigners.add(normKey);
    }
  }

  const verifiedList = Array.from(verifiedSigners);
  const count = verifiedList.length;

  if (count >= threshold) {
    return {
      valid: true,
      threshold,
      verifiedCount: count,
      verifiedSigners: verifiedList,
      reason: `Quorum satisfied: ${count} of ${threshold} required signatures verified`,
    };
  }

  return {
    valid: false,
    threshold,
    verifiedCount: count,
    verifiedSigners: verifiedList,
    reason: `Threshold quorum failed: received ${count} verified signatures, minimum required is ${threshold}`,
  };
}

/**
 * Builder class for accumulating threshold approvals from multiple distributed agents.
 */
export class ThresholdQuorumBuilder {
  private readonly token: string;
  private readonly requirement: QuorumRequirement;
  private readonly signatures: Map<string, ThresholdSignature> = new Map();

  constructor(token: string, requirement: QuorumRequirement) {
    this.token = token;
    this.requirement = requirement;
  }

  /**
   * Adds a co-signature to the builder. Validates signature cryptographically before adding.
   */
  public addSignature(sig: ThresholdSignature): boolean {
    const normKey = normalizeKeyToHex(sig.signerPublicKey);
    const allowed = this.requirement.approverPublicKeys.some(
      (pk) => normalizeKeyToHex(pk) === normKey
    );

    if (!allowed) {
      return false;
    }

    if (!verifyThresholdSignature(this.token, sig)) {
      return false;
    }

    this.signatures.set(normKey, sig);
    return true;
  }

  /**
   * Co-signs using a KeySigner directly and adds to the quorum.
   */
  public async cosign(signer: KeySigner, options?: { keyId?: string }): Promise<boolean> {
    const sig = await cosignPassport(this.token, signer, options);
    return this.addSignature(sig);
  }

  /**
   * Evaluates if the collected signatures meet the required quorum threshold.
   */
  public isComplete(): boolean {
    return this.signatures.size >= this.requirement.threshold;
  }

  /**
   * Builds the verified ThresholdPassportEnvelope. Throws if threshold is not satisfied.
   */
  public buildEnvelope(): ThresholdPassportEnvelope {
    const sigArray = Array.from(this.signatures.values());
    const evalResult = evaluateThresholdQuorum(this.token, this.requirement, sigArray);

    if (!evalResult.valid) {
      throw new Error(`Cannot build envelope: ${evalResult.reason}`);
    }

    return {
      token: this.token,
      thresholdSignatures: sigArray,
    };
  }
}
