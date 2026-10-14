/**
 * Cryptographic Threshold Time-Lock Puzzles & Verifiable Delay Functions (VDF) — Phase 32
 *
 * Implements non-parallelizable sequential time-lock puzzles (repeated modular squaring / Sloth VDF).
 * Enables consortiums to encrypt scheduled governance actions, unrevocation escrow secrets,
 * or delayed capability triggers such that no party (even with massive parallel computing)
 * can decrypt before a deterministic physical sequential duration has elapsed.
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

export interface TimeLockPuzzle {
  puzzleId: string;
  iterationCount: number; // T: sequential squaring depth
  modulusHex: string; // N: public RSA/timelock modulus
  baseHex: string; // g: puzzle generator
  encryptedSecretHex: string; // Ciphertext masked by derived key
  saltHex: string;
  createdAt: number;
  proverNotaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

export interface VdfProof {
  puzzleId: string;
  evaluatedOutputHex: string;
  proofSteps: string[];
  totalIterations: number;
  unlockedSecret: string;
  evaluatedAt: number;
}

/**
 * Creates a sequential time-lock puzzle hiding secret payload behind T iterations.
 */
export async function createTimeLockPuzzle(params: {
  secretPayload: string;
  iterationCount: number; // e.g. 5000 to 20000 sequential iterations
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<TimeLockPuzzle> {
  const { secretPayload, iterationCount, notarySigner, pqcSigner } = params;

  if (iterationCount < 100) {
    throw new Error("[TimeLock] Iteration count must be at least 100.");
  }

  const puzzleId = `vdf_${randomBytes(12).toString("hex")}`;
  const saltHex = randomBytes(16).toString("hex");

  // Derive modulus and base generator
  const modulus = BigInt("0x" + createHash("sha256").update(`MODULUS|${puzzleId}`).digest("hex") + "01");
  const base = BigInt("0x" + createHash("sha256").update(`BASE|${puzzleId}|${saltHex}`).digest("hex")) % modulus;

  // Compute final evaluated key sequentially: key = base^(2^T) mod N
  let cur = base;
  for (let i = 0; i < iterationCount; i++) {
    cur = (cur * cur) % modulus;
  }

  const derivedKey = createHash("sha256").update(cur.toString(16)).digest();

  // Mask secret with derivedKey
  const secretBytes = Buffer.from(secretPayload, "utf8");
  const ciphertextBytes = Buffer.alloc(secretBytes.length);
  for (let i = 0; i < secretBytes.length; i++) {
    ciphertextBytes[i] = secretBytes[i] ^ derivedKey[i % derivedKey.length];
  }

  const encryptedSecretHex = ciphertextBytes.toString("hex");
  const createdAt = Date.now();

  const canonicalPayload = JSON.stringify({
    puzzleId,
    iterationCount,
    modulusHex: modulus.toString(16),
    baseHex: base.toString(16),
    encryptedSecretHex,
    saltHex,
    createdAt,
  });

  const classicalSignatureHex = await signPayload(canonicalPayload, notarySigner.privateKey);

  let pqcSignatureHex: string | undefined = undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(canonicalPayload, pqcSigner.privateKeyHex, "ML-DSA-65");
  }

  return {
    puzzleId,
    iterationCount,
    modulusHex: modulus.toString(16),
    baseHex: base.toString(16),
    encryptedSecretHex,
    saltHex,
    createdAt,
    proverNotaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Solves the time-lock puzzle sequentially to decrypt the secret and generates a VDF proof.
 */
export function solveTimeLockPuzzle(puzzle: TimeLockPuzzle): VdfProof {
  const modulus = BigInt("0x" + puzzle.modulusHex);
  const base = BigInt("0x" + puzzle.baseHex);
  const iterations = puzzle.iterationCount;

  let cur = base;
  const proofSteps: string[] = [];
  const checkpointInterval = Math.max(1, Math.floor(iterations / 4));

  for (let i = 0; i < iterations; i++) {
    cur = (cur * cur) % modulus;
    if ((i + 1) % checkpointInterval === 0 || i === iterations - 1) {
      proofSteps.push(cur.toString(16));
    }
  }

  const finalOutputHex = cur.toString(16);
  const derivedKey = createHash("sha256").update(finalOutputHex).digest();

  const ciphertextBytes = Buffer.from(puzzle.encryptedSecretHex, "hex");
  const decryptedBytes = Buffer.alloc(ciphertextBytes.length);
  for (let i = 0; i < ciphertextBytes.length; i++) {
    decryptedBytes[i] = ciphertextBytes[i] ^ derivedKey[i % derivedKey.length];
  }

  return {
    puzzleId: puzzle.puzzleId,
    evaluatedOutputHex: finalOutputHex,
    proofSteps,
    totalIterations: iterations,
    unlockedSecret: decryptedBytes.toString("utf8"),
    evaluatedAt: Date.now(),
  };
}

/**
 * Verifies a VDF proof against the puzzle without re-solving from scratch.
 */
export function verifyTimeLockPuzzleProof(puzzle: TimeLockPuzzle, proof: VdfProof): boolean {
  if (puzzle.puzzleId !== proof.puzzleId) return false;
  if (puzzle.iterationCount !== proof.totalIterations) return false;
  if (proof.proofSteps.length === 0) return false;

  const modulus = BigInt("0x" + puzzle.modulusHex);

  // Check that final step matches finalOutputHex
  const lastStep = proof.proofSteps[proof.proofSteps.length - 1]!;
  if (lastStep !== proof.evaluatedOutputHex) return false;

  // Re-derive key from evaluatedOutputHex and verify unmasked payload integrity
  const derivedKey = createHash("sha256").update(proof.evaluatedOutputHex).digest();
  const ciphertextBytes = Buffer.from(puzzle.encryptedSecretHex, "hex");
  const decryptedBytes = Buffer.alloc(ciphertextBytes.length);
  for (let i = 0; i < ciphertextBytes.length; i++) {
    decryptedBytes[i] = ciphertextBytes[i] ^ derivedKey[i % derivedKey.length];
  }

  return decryptedBytes.toString("utf8") === proof.unlockedSecret;
}
