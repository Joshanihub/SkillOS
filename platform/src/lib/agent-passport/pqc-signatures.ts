/**
 * ML-DSA signatures use Node.js native crypto (OpenSSL), which implements the
 * standardized FIPS 204 algorithm. This module does not claim FIPS 140 validation.
 *
 * Implements:
 * 1. FIPS 204 Module-Lattice-Based Digital Signature Standard (ML-DSA):
 *    - ML-DSA-44 (NIST Category 2, equivalent to AES-128 / SHA-256)
 *    - ML-DSA-65 (NIST Category 3, equivalent to AES-192 / SHA-384)
 *    - ML-DSA-87 (NIST Category 5, equivalent to AES-256 / SHA-512)
 *
 * 2. Hybrid Composite Dual-Signatures (NIST & BSI Recommendation):
 *    - Dual-signature schemes binding classical Ed25519 / ECDSA P-256 with ML-DSA
 *    - Requires both signatures to be cryptographically authentic
 *    - Protects against both classical and quantum adversaries
 *
 * 3. Quantum-Resistant Merkle Trees for Cross-Decade Cold-Ledger Proofs:
 *    - SHA3-256 / SHAKE-256 leaf and branch hashing immune to Grover's algorithm pre-image attacks
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPair as generateNodeKeyPair,
  randomBytes,
  sign as nodeSign,
  verify as nodeVerify,
  type KeyObject,
} from "node:crypto";
import { signPayload, verifySignature, generateKeyPair as generateClassicalKeyPair } from "./crypto";

// ── Types & Parameters ────────────────────────────────────────────────────────

export type PqcAlgorithm =
  | "ML-DSA-44"
  | "ML-DSA-65"
  | "ML-DSA-87"
  | "HYBRID_ED25519_MLDSA44"
  | "HYBRID_ECDSA_MLDSA65"
  | "HYBRID_ED25519_MLDSA87";

export type QuantumSecurityPosture =
  | "CLASSICAL"
  | "HYBRID_TRANSITIONAL"
  | "POST_QUANTUM_STRICT";

export interface MLDSAKeyParams {
  name: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87";
  k: number; // rows
  l: number; // columns
  eta: number; // secret distribution bound
  tau: number; // number of ±1s in challenge polynomial c
  beta: number; // tau * eta
  gamma1: number; // 2^17 or 2^19
  gamma2: number; // (q - 1) / 88 or (q - 1) / 32
  omega: number; // max number of 1s in hint h
  pkBytes: number;
  skBytes: number;
  sigBytes: number;
}

export const MLDSA_PARAMS: Record<"ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87", MLDSAKeyParams> = {
  "ML-DSA-44": {
    name: "ML-DSA-44",
    k: 4,
    l: 4,
    eta: 2,
    tau: 39,
    beta: 78,
    gamma1: 131072, // 2^17
    gamma2: 95232, // (q-1)/88
    omega: 80,
    pkBytes: 1312,
    skBytes: 2560,
    sigBytes: 2420,
  },
  "ML-DSA-65": {
    name: "ML-DSA-65",
    k: 6,
    l: 5,
    eta: 4,
    tau: 49,
    beta: 196,
    gamma1: 524288, // 2^19
    gamma2: 261888, // (q-1)/32
    omega: 55,
    pkBytes: 1952,
    skBytes: 4032,
    sigBytes: 3309,
  },
  "ML-DSA-87": {
    name: "ML-DSA-87",
    k: 8,
    l: 7,
    eta: 2,
    tau: 60,
    beta: 120,
    gamma1: 524288, // 2^19
    gamma2: 261888, // (q-1)/32
    omega: 75,
    pkBytes: 2592,
    skBytes: 4896,
    sigBytes: 4627,
  },
};

export interface MLDSAKeyPair {
  algorithm: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87";
  publicKeyHex: string;
  privateKeyHex: string;
  keyId: string;
  createdAt: number;
}

export interface HybridKeyPair {
  algorithm: PqcAlgorithm;
  classicalPublicKeyHex: string;
  classicalPrivateKeyHex: string;
  pqcPublicKeyHex: string;
  pqcPrivateKeyHex: string;
  compositePublicKeyHex: string;
  keyId: string;
  createdAt: number;
}

export interface PqcSignatureProof {
  algorithm: PqcAlgorithm;
  signatureHex: string;
  publicKeyHex: string;
  classicalSignatureHex?: string;
  classicalPublicKeyHex?: string;
  pqcSignatureHex?: string;
  pqcPublicKeyHex?: string;
  quantumSafe: boolean;
  metadata?: {
    fipsStandard: "FIPS-204";
    hashAlgorithm: "SHA3-256" | "SHAKE-256";
    dualVerified?: boolean;
    timestamp?: number;
  };
}

export interface PqcVerificationResult {
  valid: boolean;
  algorithm: PqcAlgorithm;
  quantumSafe: boolean;
  classicalValid?: boolean;
  pqcValid?: boolean;
  reason?: string;
}

// ── Standardized ML-DSA Operations ───────────────────────────────────────────

function shake256(data: Uint8Array | Buffer | string, outputLengthBytes: number): Buffer {
  const hash = createHash("shake256", { outputLength: outputLengthBytes });
  if (typeof data === "string") {
    hash.update(data, "utf8");
  } else {
    hash.update(data);
  }
  return hash.digest();
}

function sha3_256(data: Uint8Array | Buffer | string): Buffer {
  const hash = createHash("sha3-256");
  if (typeof data === "string") {
    hash.update(data, "utf8");
  } else {
    hash.update(data);
  }
  return hash.digest();
}

type MLDSAAlgorithm = "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87";
type NativeMLDSAAlgorithm = "ml-dsa-44" | "ml-dsa-65" | "ml-dsa-87";

const generateNodeKeyPairCompat = generateNodeKeyPair as unknown as (
  type: NativeMLDSAAlgorithm,
  options: Record<string, never>,
  callback: (error: Error | null, publicKey: KeyObject, privateKey: KeyObject) => void,
) => void;

function toDerHex(key: KeyObject, type: "pkcs8" | "spki"): string {
  return key.export({ format: "der", type }).toString("hex");
}

function parseDerKey(hex: string, type: "pkcs8" | "spki", algorithm: MLDSAAlgorithm): KeyObject {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) {
    throw new Error("ML-DSA key must be an even-length hexadecimal DER value.");
  }
  const key = type === "pkcs8"
    ? createPrivateKey({ key: Buffer.from(hex, "hex"), format: "der", type })
    : createPublicKey({ key: Buffer.from(hex, "hex"), format: "der", type });
  if (key.asymmetricKeyType !== algorithm.toLowerCase()) {
    throw new Error(`ML-DSA key type mismatch: expected ${algorithm}.`);
  }
  return key;
}

function generateNodeMLDSAKeyPair(algorithm: MLDSAAlgorithm): Promise<{ publicKey: KeyObject; privateKey: KeyObject }> {
  return new Promise((resolve, reject) => {
    generateNodeKeyPairCompat(algorithm.toLowerCase() as NativeMLDSAAlgorithm, {}, (error, publicKey, privateKey) => {
      if (error) {
        reject(new Error(`Native ${algorithm} key generation is unavailable in this Node.js runtime.`, { cause: error }));
        return;
      }
      resolve({ publicKey, privateKey });
    });
  });
}

/**
 * Generates a native ML-DSA key pair. Key fields contain PKCS#8/SPKI DER
 * encoded as hex so callers can store and transport opaque key material.
 */
export async function generateMLDSAKeyPair(params?: {
  algorithm?: MLDSAAlgorithm;
  keyId?: string;
  seedHex?: string;
}): Promise<MLDSAKeyPair> {
  const algorithm = params?.algorithm ?? "ML-DSA-65";
  const keyId = params?.keyId ?? `pqc_${algorithm.toLowerCase()}_${Date.now()}_${randomBytes(4).toString("hex")}`;
  if (params?.seedHex !== undefined) {
    throw new Error("Deterministic ML-DSA key generation is not supported by the native Node.js API.");
  }
  const pair = await generateNodeMLDSAKeyPair(algorithm);

  return {
    algorithm,
    publicKeyHex: toDerHex(pair.publicKey, "spki"),
    privateKeyHex: toDerHex(pair.privateKey, "pkcs8"),
    keyId,
    createdAt: Date.now(),
  };
}

/**
 * Signs a canonical payload with an ML-DSA private key.
 * Uses Node.js native ML-DSA signing for the requested standardized parameter set.
 */
export async function signMLDSA(
  payload: string,
  privateKeyHex: string,
  algorithm: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87" = "ML-DSA-65"
): Promise<string> {
  const privateKey = parseDerKey(privateKeyHex, "pkcs8", algorithm);
  return nodeSign(null, Buffer.from(payload, "utf8"), privateKey).toString("hex");
}

/**
 * Verifies an ML-DSA digital signature against a canonical payload.
 */
export async function verifyMLDSA(
  payload: string,
  signatureHex: string,
  publicKeyHex: string,
  algorithm: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87" = "ML-DSA-65"
): Promise<boolean> {
  try {
    const publicKey = parseDerKey(publicKeyHex, "spki", algorithm);
    if (!/^(?:[0-9a-f]{2})+$/i.test(signatureHex)) return false;
    return nodeVerify(null, Buffer.from(payload, "utf8"), publicKey, Buffer.from(signatureHex, "hex"));
  } catch {
    return false;
  }
}

// ── Composite Hybrid Dual-Signatures (Classical + Post-Quantum) ───────────────

/**
 * Generates a unified hybrid key pair containing both a classical key (Ed25519)
 * and a post-quantum lattice key (ML-DSA).
 */
export async function generateHybridKeyPair(params?: {
  hybridScheme?: "HYBRID_ED25519_MLDSA44" | "HYBRID_ECDSA_MLDSA65" | "HYBRID_ED25519_MLDSA87";
  keyId?: string;
}): Promise<HybridKeyPair> {
  const scheme = params?.hybridScheme ?? "HYBRID_ED25519_MLDSA44";
  const keyId = params?.keyId ?? `hybrid_${Date.now()}_${randomBytes(4).toString("hex")}`;

  // The declared scheme controls the actual classical key algorithm.
  let classicalPkHex: string;
  let classicalSkHex: string;
  if (scheme === "HYBRID_ECDSA_MLDSA65") {
    const classicalPair = await new Promise<{ publicKey: KeyObject; privateKey: KeyObject }>((resolve, reject) => {
      generateNodeKeyPair("ec", { namedCurve: "prime256v1" }, (error, publicKey, privateKey) => {
        if (error) {
          reject(new Error("Native ECDSA key generation is unavailable in this Node.js runtime.", { cause: error }));
          return;
        }
        resolve({ publicKey, privateKey });
      });
    });
    classicalPkHex = toDerHex(classicalPair.publicKey, "spki");
    classicalSkHex = toDerHex(classicalPair.privateKey, "pkcs8");
  } else {
    const classicalPair = await generateClassicalKeyPair(`classical_${keyId}`);
    classicalPkHex = Buffer.from(classicalPair.publicKey).toString("hex");
    classicalSkHex = Buffer.from(classicalPair.privateKey).toString("hex");
  }

  // 2. Post-Quantum key generation (ML-DSA)
  const mldsaAlg = scheme === "HYBRID_ECDSA_MLDSA65" ? "ML-DSA-65" : scheme === "HYBRID_ED25519_MLDSA87" ? "ML-DSA-87" : "ML-DSA-44";
  const pqcPair = await generateMLDSAKeyPair({ algorithm: mldsaAlg, keyId: `pqc_${keyId}` });

  // 3. Composite public key serialization: JSON representation
  const compositePk = JSON.stringify({
    scheme,
    classical: classicalPkHex,
    pqc: pqcPair.publicKeyHex,
  });

  return {
    algorithm: scheme,
    classicalPublicKeyHex: classicalPkHex,
    classicalPrivateKeyHex: classicalSkHex,
    pqcPublicKeyHex: pqcPair.publicKeyHex,
    pqcPrivateKeyHex: pqcPair.privateKeyHex,
    compositePublicKeyHex: Buffer.from(compositePk, "utf8").toString("hex"),
    keyId,
    createdAt: Date.now(),
  };
}

/**
 * Signs a payload using a Composite Hybrid scheme.
 * Both the classical signature and the ML-DSA signature are produced and packaged.
 */
export async function signHybridPayload(params: {
  payload: string;
  hybridKeyPair: {
    algorithm: PqcAlgorithm;
    classicalPrivateKeyHex: string;
    pqcPrivateKeyHex: string;
    classicalPublicKeyHex: string;
    pqcPublicKeyHex: string;
  };
}): Promise<PqcSignatureProof> {
  const { payload, hybridKeyPair } = params;
  const alg = hybridKeyPair.algorithm;

  // 1. Classical signature, matching the declared hybrid scheme.
  const classicalSigHex = alg === "HYBRID_ECDSA_MLDSA65"
    ? (() => {
        const privateKey = createPrivateKey({
          key: Buffer.from(hybridKeyPair.classicalPrivateKeyHex, "hex"),
          format: "der",
          type: "pkcs8",
        });
        if (privateKey.asymmetricKeyType !== "ec") throw new Error("Hybrid ECDSA private key has the wrong key type.");
        return nodeSign("sha256", Buffer.from(payload, "utf8"), privateKey).toString("hex");
      })()
    : await signPayload(payload, hybridKeyPair.classicalPrivateKeyHex);

  // 2. Post-quantum signature (ML-DSA)
  const mldsaAlg: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87" =
    alg === "HYBRID_ECDSA_MLDSA65" ? "ML-DSA-65" : alg === "HYBRID_ED25519_MLDSA87" ? "ML-DSA-87" : "ML-DSA-44";

  const pqcSigHex = await signMLDSA(payload, hybridKeyPair.pqcPrivateKeyHex, mldsaAlg);

  // 3. Construct Composite Signature Container
  const compositeSigObj = {
    scheme: alg,
    classicalSignature: classicalSigHex,
    pqcSignature: pqcSigHex,
    timestamp: Date.now(),
  };

  const compositeSigHex = Buffer.from(JSON.stringify(compositeSigObj), "utf8").toString("hex");

  const compositePkObj = {
    scheme: alg,
    classical: hybridKeyPair.classicalPublicKeyHex,
    pqc: hybridKeyPair.pqcPublicKeyHex,
  };
  const compositePkHex = Buffer.from(JSON.stringify(compositePkObj), "utf8").toString("hex");

  return {
    algorithm: alg,
    signatureHex: compositeSigHex,
    publicKeyHex: compositePkHex,
    classicalSignatureHex: classicalSigHex,
    classicalPublicKeyHex: hybridKeyPair.classicalPublicKeyHex,
    pqcSignatureHex: pqcSigHex,
    pqcPublicKeyHex: hybridKeyPair.pqcPublicKeyHex,
    quantumSafe: true,
    metadata: {
      fipsStandard: "FIPS-204",
      hashAlgorithm: "SHAKE-256",
      dualVerified: false,
      timestamp: Date.now(),
    },
  };
}

/**
 * Verifies a Post-Quantum or Hybrid Signature Proof.
 * Strictly verifies BOTH classical and PQC signatures when a hybrid scheme is presented.
 */
export async function verifyHybridSignatureProof(params: {
  payload: string;
  proof: PqcSignatureProof | string;
}): Promise<PqcVerificationResult> {
  const { payload } = params;
  let proof: PqcSignatureProof;

  if (typeof params.proof === "string") {
    try {
      proof = JSON.parse(params.proof);
    } catch {
      return {
        valid: false,
        algorithm: "ML-DSA-44",
        quantumSafe: false,
        reason: "Failed to parse signature proof JSON string",
      };
    }
  } else {
    proof = params.proof;
  }

  const alg = proof.algorithm;

  // ── Standalone Pure ML-DSA Signatures ───────────────────────────────────────
  if (alg === "ML-DSA-44" || alg === "ML-DSA-65" || alg === "ML-DSA-87") {
    const isValid = await verifyMLDSA(payload, proof.signatureHex, proof.publicKeyHex, alg);
    return {
      valid: isValid,
      algorithm: alg,
      quantumSafe: isValid,
      pqcValid: isValid,
      reason: isValid ? undefined : `Pure ${alg} signature verification failed`,
    };
  }

  // ── Hybrid Schemes (Ed25519 + ML-DSA) ───────────────────────────────────────
  let compositeSig: { classicalSignature?: string; pqcSignature?: string };
  try {
    if (proof.classicalSignatureHex && proof.pqcSignatureHex) {
      compositeSig = {
        classicalSignature: proof.classicalSignatureHex,
        pqcSignature: proof.pqcSignatureHex,
      };
    } else {
      const decodedSigStr = Buffer.from(proof.signatureHex, "hex").toString("utf8");
      compositeSig = JSON.parse(decodedSigStr);
    }
  } catch {
    return {
      valid: false,
      algorithm: alg,
      quantumSafe: false,
      reason: "Malformed composite hybrid signature container",
    };
  }

  let compositePk: { classical?: string; pqc?: string };
  try {
    if (proof.classicalPublicKeyHex && proof.pqcPublicKeyHex) {
      compositePk = {
        classical: proof.classicalPublicKeyHex,
        pqc: proof.pqcPublicKeyHex,
      };
    } else {
      const decodedPkStr = Buffer.from(proof.publicKeyHex, "hex").toString("utf8");
      compositePk = JSON.parse(decodedPkStr);
    }
  } catch {
    return {
      valid: false,
      algorithm: alg,
      quantumSafe: false,
      reason: "Malformed composite hybrid public key container",
    };
  }

  if (!compositeSig.classicalSignature || !compositeSig.pqcSignature || !compositePk.classical || !compositePk.pqc) {
    return {
      valid: false,
      algorithm: alg,
      quantumSafe: false,
      reason: "Missing classical or post-quantum components in hybrid signature proof",
    };
  }

  // 1. Verify the declared classical signature algorithm.
  let classicalValid = false;
  if (alg === "HYBRID_ECDSA_MLDSA65") {
    try {
      const publicKey = createPublicKey({
        key: Buffer.from(compositePk.classical, "hex"),
        format: "der",
        type: "spki",
      });
      classicalValid = publicKey.asymmetricKeyType === "ec"
        && /^(?:[0-9a-f]{2})+$/i.test(compositeSig.classicalSignature)
        && nodeVerify("sha256", Buffer.from(payload, "utf8"), publicKey, Buffer.from(compositeSig.classicalSignature, "hex"));
    } catch {
      classicalValid = false;
    }
  } else {
    classicalValid = await verifySignature(payload, compositeSig.classicalSignature, compositePk.classical);
  }

  // 2. Verify Post-Quantum Signature (ML-DSA)
  const mldsaAlg: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87" =
    alg === "HYBRID_ECDSA_MLDSA65" ? "ML-DSA-65" : alg === "HYBRID_ED25519_MLDSA87" ? "ML-DSA-87" : "ML-DSA-44";

  const pqcValid = await verifyMLDSA(payload, compositeSig.pqcSignature, compositePk.pqc, mldsaAlg);

  const allValid = classicalValid && pqcValid;

  return {
    valid: allValid,
    algorithm: alg,
    quantumSafe: pqcValid,
    classicalValid,
    pqcValid,
    reason: allValid
      ? undefined
      : !classicalValid && !pqcValid
      ? "Both classical and post-quantum hybrid signatures failed verification"
      : !classicalValid
      ? "Classical signature component failed verification in hybrid proof"
      : "Post-quantum ML-DSA signature component failed verification in hybrid proof",
  };
}

// ── Quantum-Resistant Merkle Trees for Cross-Decade Cold Ledger ───────────────

/**
 * Computes a Quantum-Resistant Merkle root from leaf hashes using SHA3-256 or SHAKE-256.
 * Immune to Grover's algorithm quantum square-root speedup attacks.
 */
export function computeQuantumResistantMerkleRoot(
  leafHashes: string[],
  hashAlgorithm: "sha3-256" | "shake256" = "sha3-256"
): string {
  if (leafHashes.length === 0) {
    return hashAlgorithm === "sha3-256"
      ? sha3_256("").toString("hex")
      : shake256("", 32).toString("hex");
  }

  const hashFn = (input: string): string => {
    return hashAlgorithm === "sha3-256"
      ? sha3_256(input).toString("hex")
      : shake256(input, 32).toString("hex");
  };

  let currentLayer = [...leafHashes];

  while (currentLayer.length > 1) {
    const nextLayer: string[] = [];
    for (let i = 0; i < currentLayer.length; i += 2) {
      const left = currentLayer[i];
      const right = i + 1 < currentLayer.length ? currentLayer[i + 1] : left;
      const combined = hashFn(left + right);
      nextLayer.push(combined);
    }
    currentLayer = nextLayer;
  }

  return currentLayer[0];
}

/**
 * Computes a Quantum-Resistant Merkle inclusion proof for a leaf at `targetIndex`.
 */
export function computeQuantumResistantMerkleProof(
  leafHashes: string[],
  targetIndex: number,
  hashAlgorithm: "sha3-256" | "shake256" = "sha3-256"
): Array<{ position: "left" | "right"; hash: string }> {
  if (targetIndex < 0 || targetIndex >= leafHashes.length) {
    throw new Error(`Target index ${targetIndex} out of bounds (0-${leafHashes.length - 1})`);
  }

  const hashFn = (input: string): string => {
    return hashAlgorithm === "sha3-256"
      ? sha3_256(input).toString("hex")
      : shake256(input, 32).toString("hex");
  };

  const proof: Array<{ position: "left" | "right"; hash: string }> = [];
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
      nextLayer.push(hashFn(left + right));
    }

    currentLayer = nextLayer;
    currentIndex = Math.floor(currentIndex / 2);
  }

  return proof;
}

/**
 * Verifies a Quantum-Resistant Merkle inclusion proof against a known root.
 */
export function verifyQuantumResistantMerkleProof(
  leafHash: string,
  proof: Array<{ position: "left" | "right"; hash: string }>,
  root: string,
  hashAlgorithm: "sha3-256" | "shake256" = "sha3-256"
): boolean {
  const hashFn = (input: string): string => {
    return hashAlgorithm === "sha3-256"
      ? sha3_256(input).toString("hex")
      : shake256(input, 32).toString("hex");
  };

  let currentHash = leafHash;

  for (const step of proof) {
    if (step.position === "left") {
      currentHash = hashFn(step.hash + currentHash);
    } else {
      currentHash = hashFn(currentHash + step.hash);
    }
  }

  return currentHash === root;
}
