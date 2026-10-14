/**
 * Decentralized Agent Capability Revocation Registry & Real-Time Status Lists — Phase 23
 *
 * Implements W3C Bitstring Status List 2021 / 2026 for sub-millisecond, privacy-preserving
 * revocation checks of Agent Passports, DIDs, and Verifiable Credentials.
 * Features compressed bitstrings, Merkle inclusion proofs of status bits, CAS anchoring,
 * and dual-notary (Ed25519 + ML-DSA-65) attestation.
 */

import { createHash, randomBytes } from "crypto";
import { gzipSync, gunzipSync } from "zlib";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { putCasBlob, getCasBlob } from "./cas-storage";

export interface StatusListManifest {
  "@context": [
    "https://www.w3.org/ns/credentials/v2",
    "https://w3id.org/vc/status-list"
  ];
  id: string;
  type: ["VerifiableCredential", "BitstringStatusListCredential"];
  issuer: string;
  validFrom: string;
  validUntil: string;
  statusPurpose: "revocation" | "suspension";
  encodedList: string; // Base64url-encoded gzipped bitstring
  totalEntries: number;
  merkleRoot: string;
  chunkSize: number;
  casUri?: string;
  proof: {
    type: "SkillOsDualAttestation2026";
    created: string;
    verificationMethod: string;
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex: string;
    pqcPublicKeyHex: string;
  };
}

export interface StatusIndexProof {
  statusListId: string;
  statusIndex: number;
  revoked: boolean;
  leafHash: string;
  merkleProof: string[];
  merkleRoot: string;
  verifiedAt: number;
}

/**
 * Creates a raw binary buffer bitstring of specified size in entries.
 */
export function createBitstring(totalEntries: number): Buffer {
  const byteLength = Math.ceil(totalEntries / 8);
  return Buffer.alloc(byteLength, 0);
}

/**
 * Sets a specific bit index in the bitstring.
 */
export function setBit(bitstring: Buffer, index: number, value: boolean): void {
  const byteIndex = Math.floor(index / 8);
  const bitOffset = index % 8;
  if (byteIndex >= bitstring.length) {
    throw new Error(`Status list index ${index} out of bounds (max ${bitstring.length * 8 - 1})`);
  }
  if (value) {
    bitstring[byteIndex]! |= (1 << (7 - bitOffset));
  } else {
    bitstring[byteIndex]! &= ~(1 << (7 - bitOffset));
  }
}

/**
 * Reads a specific bit index from the bitstring.
 */
export function getBit(bitstring: Buffer, index: number): boolean {
  const byteIndex = Math.floor(index / 8);
  const bitOffset = index % 8;
  if (byteIndex >= bitstring.length) {
    throw new Error(`Status list index ${index} out of bounds (max ${bitstring.length * 8 - 1})`);
  }
  return ((bitstring[byteIndex]! >> (7 - bitOffset)) & 1) === 1;
}

/**
 * Encodes bitstring using gzip + base64url.
 */
export function encodeBitstring(bitstring: Buffer): string {
  const gzipped = gzipSync(bitstring);
  return gzipped.toString("base64url");
}

/**
 * Decodes base64url + gunzip into raw bitstring.
 */
export function decodeBitstring(encoded: string): Buffer {
  const gzipped = Buffer.from(encoded, "base64url");
  return gunzipSync(gzipped);
}

/**
 * Computes Merkle root and chunk leaves for a bitstring partitioned by chunkSize.
 */
export function computeBitstringMerkleTree(
  bitstring: Buffer,
  chunkSize = 64
): { leaves: string[]; root: string } {
  const leaves: string[] = [];
  for (let i = 0; i < bitstring.length; i += chunkSize) {
    const chunk = bitstring.subarray(i, Math.min(i + chunkSize, bitstring.length));
    const leafHash = createHash("sha256").update(chunk).digest("hex");
    leaves.push(leafHash);
  }

  if (leaves.length === 0) {
    const emptyHash = createHash("sha256").update(Buffer.alloc(0)).digest("hex");
    return { leaves: [emptyHash], root: emptyHash };
  }

  let layer = [...leaves];
  while (layer.length > 1) {
    const nextLayer: string[] = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i]!;
      const right = i + 1 < layer.length ? layer[i + 1]! : left;
      const combined = createHash("sha256").update(left + right).digest("hex");
      nextLayer.push(combined);
    }
    layer = nextLayer;
  }

  return { leaves, root: layer[0]! };
}

/**
 * Generates and attests a full W3C Bitstring Status List Credential.
 */
export async function createStatusListManifest(params: {
  issuerDid: string;
  totalEntries: number;
  revokedIndices?: number[];
  validityDays?: number;
  chunkSize?: number;
  issuerNotaries: {
    classicalSigner: { privateKey: Uint8Array | string; publicKeyHex: string };
    pqcSigner: { privateKeyHex: string; publicKeyHex: string };
  };
  anchorToCas?: boolean;
}): Promise<StatusListManifest> {
  const {
    issuerDid,
    totalEntries,
    revokedIndices = [],
    validityDays = 30,
    chunkSize = 64,
    issuerNotaries,
    anchorToCas = true,
  } = params;

  const bitstring = createBitstring(totalEntries);
  for (const idx of revokedIndices) {
    setBit(bitstring, idx, true);
  }

  const encodedList = encodeBitstring(bitstring);
  const { root: merkleRoot } = computeBitstringMerkleTree(bitstring, chunkSize);

  const now = new Date();
  const validUntil = new Date(now.getTime() + validityDays * 86400000);
  const listId = `urn:uuid:${randomBytes(16).toString("hex")}`;

  const manifestWithoutProof = {
    "@context": [
      "https://www.w3.org/ns/credentials/v2",
      "https://w3id.org/vc/status-list",
    ] as [
      "https://www.w3.org/ns/credentials/v2",
      "https://w3id.org/vc/status-list"
    ],
    id: listId,
    type: ["VerifiableCredential", "BitstringStatusListCredential"] as [
      "VerifiableCredential",
      "BitstringStatusListCredential"
    ],
    issuer: issuerDid,
    validFrom: now.toISOString(),
    validUntil: validUntil.toISOString(),
    statusPurpose: "revocation" as const,
    encodedList,
    totalEntries,
    merkleRoot,
    chunkSize,
  };

  const canonicalPayload = JSON.stringify(manifestWithoutProof);
  const classicalSig = await signPayload(
    canonicalPayload,
    issuerNotaries.classicalSigner.privateKey
  );
  const pqcSig = await signMLDSA(
    canonicalPayload,
    issuerNotaries.pqcSigner.privateKeyHex,
    "ML-DSA-65"
  );

  const manifest: StatusListManifest = {
    ...manifestWithoutProof,
    proof: {
      type: "SkillOsDualAttestation2026",
      created: now.toISOString(),
      verificationMethod: `${issuerDid}#status-key-1`,
      classicalSignatureHex: classicalSig,
      classicalPublicKeyHex: issuerNotaries.classicalSigner.publicKeyHex,
      pqcSignatureHex: pqcSig,
      pqcPublicKeyHex: issuerNotaries.pqcSigner.publicKeyHex,
    },
  };

  if (anchorToCas) {
    try {
      const casRef = await putCasBlob(JSON.stringify(manifest, null, 2), {
        contentType: "application/json",
        cloudPush: false,
      });
      manifest.casUri = casRef.uri;
    } catch (err) {
      console.warn("[StatusList] Failed to anchor to CAS:", err);
    }
  }

  return manifest;
}

/**
 * Generates an inclusion proof that a specific bit index has a given revocation status.
 */
export function generateStatusIndexProof(
  manifest: StatusListManifest,
  index: number
): StatusIndexProof {
  const bitstring = decodeBitstring(manifest.encodedList);
  const isRevoked = getBit(bitstring, index);

  const chunkSize = manifest.chunkSize || 64;
  const chunkIndex = Math.floor(Math.floor(index / 8) / chunkSize);

  const { leaves, root } = computeBitstringMerkleTree(bitstring, chunkSize);
  const leafHash = leaves[chunkIndex] || leaves[0]!;

  // Build Merkle proof branch
  const proof: string[] = [];
  let layer = [...leaves];
  let currIdx = chunkIndex;

  while (layer.length > 1) {
    const isRight = currIdx % 2 === 1;
    const siblingIdx = isRight ? currIdx - 1 : currIdx + 1;
    if (siblingIdx < layer.length) {
      proof.push(layer[siblingIdx]!);
    } else {
      proof.push(layer[currIdx]!);
    }

    const nextLayer: string[] = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i]!;
      const right = i + 1 < layer.length ? layer[i + 1]! : left;
      nextLayer.push(createHash("sha256").update(left + right).digest("hex"));
    }
    layer = nextLayer;
    currIdx = Math.floor(currIdx / 2);
  }

  return {
    statusListId: manifest.id,
    statusIndex: index,
    revoked: isRevoked,
    leafHash,
    merkleProof: proof,
    merkleRoot: root,
    verifiedAt: Date.now(),
  };
}

/**
 * Verifies a status list manifest's signatures and Merkle integrity.
 */
export async function verifyStatusListManifest(
  manifest: StatusListManifest
): Promise<{ valid: boolean; reason?: string }> {
  const { proof, casUri, ...manifestWithoutProof } = manifest;
  const canonicalPayload = JSON.stringify(manifestWithoutProof);

  const classicalOk = await verifySignature(
    canonicalPayload,
    proof.classicalSignatureHex,
    proof.classicalPublicKeyHex
  );
  if (!classicalOk) {
    return { valid: false, reason: "Invalid classical signature" };
  }

  const pqcOk = await verifyMLDSA(
    canonicalPayload,
    proof.pqcSignatureHex,
    proof.pqcPublicKeyHex,
    "ML-DSA-65"
  );
  if (!pqcOk) {
    return { valid: false, reason: "Invalid PQC ML-DSA signature" };
  }

  const bitstring = decodeBitstring(manifest.encodedList);
  const { root } = computeBitstringMerkleTree(bitstring, manifest.chunkSize);
  if (root !== manifest.merkleRoot) {
    return { valid: false, reason: "Merkle root mismatch with decoded bitstring" };
  }

  return { valid: true };
}
