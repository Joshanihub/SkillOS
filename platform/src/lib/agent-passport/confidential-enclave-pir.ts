/**
 * Confidential Enclave Private Information Retrieval (PIR) — Phase 26
 *
 * Implements privacy-preserving capability lookups for sovereign agent enclaves.
 * Allows an edge validator or auditor to check whether an agent is authorized for a
 * capability without revealing which skill or resource is being evaluated.
 * Uses homomorphic blinded query vectors, inner-product evaluation, and dual-attested
 * capability masks.
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

export interface PirCapabilityDatabase {
  dbId: string;
  totalSkills: number;
  skillNames: string[];
  /** Bitmask for the agent: 1 if authorized, 0 otherwise */
  authorizedBitmask: number[];
  dbCommitment: string;
}

export interface BlindedPirQuery {
  queryId: string;
  dbId: string;
  blindedVector: string[]; // Encrypted/blinded selection coefficients
  ephemeralPublicKeyHex: string;
  clientNonceHex: string;
}

export interface PirResponse {
  queryId: string;
  encryptedResultHex: string; // Inner product evaluation result
  serverProof: {
    dbCommitment: string;
    evaluatedAt: number;
    signatureHex: string;
    serverPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

/**
 * Initializes a capability database for an agent.
 */
export function createPirCapabilityDatabase(params: {
  dbId: string;
  allSkills: string[];
  authorizedSkills: string[];
}): PirCapabilityDatabase {
  const { dbId, allSkills, authorizedSkills } = params;
  const sortedSkills = [...allSkills].sort();

  const authorizedBitmask = sortedSkills.map(skill => (authorizedSkills.includes(skill) ? 1 : 0));

  const dbCommitment = createHash("sha256")
    .update(`PIR_DB|${dbId}|${sortedSkills.join(",")}|${authorizedBitmask.join(",")}`)
    .digest("hex");

  return {
    dbId,
    totalSkills: sortedSkills.length,
    skillNames: sortedSkills,
    authorizedBitmask,
    dbCommitment,
  };
}

/**
 * Generates a blinded PIR query for targetSkillIndex without revealing targetSkillIndex.
 */
export function generateBlindedPirQuery(params: {
  db: PirCapabilityDatabase;
  targetSkillIndex: number;
  secretSeedHex: string;
}): { query: BlindedPirQuery; blindingKey: Buffer } {
  const { db, targetSkillIndex, secretSeedHex } = params;

  if (targetSkillIndex < 0 || targetSkillIndex >= db.totalSkills) {
    throw new Error(`Target skill index ${targetSkillIndex} out of bounds (max ${db.totalSkills - 1})`);
  }

  const queryId = `pir_q_${randomBytes(12).toString("hex")}`;
  const clientNonceHex = randomBytes(16).toString("hex");
  const blindingKey = createHash("sha256")
    .update(`BLINDING_KEY|${secretSeedHex}|${clientNonceHex}`)
    .digest();

  // Construct blinded query vector where vector[targetSkillIndex] = blinded(1), others = blinded(0)
  const blindedVector: string[] = [];
  for (let i = 0; i < db.totalSkills; i++) {
    const isTarget = i === targetSkillIndex ? 1 : 0;
    const randomMask = createHash("sha256")
      .update(blindingKey)
      .update(Buffer.from([i]))
      .digest();

    // Homomorphic blinding: (isTarget + mask) mod 256
    const blindedVal = (isTarget + randomMask[0]!) % 256;
    blindedVector.push(blindedVal.toString(16).padStart(2, "0"));
  }

  const ephemeralPublicKeyHex = createHash("sha256").update(blindingKey).digest("hex");

  return {
    query: {
      queryId,
      dbId: db.dbId,
      blindedVector,
      ephemeralPublicKeyHex,
      clientNonceHex,
    },
    blindingKey,
  };
}

/**
 * Evaluates the blinded query against the authorized database without learning the query index.
 */
export async function evaluatePirQuery(params: {
  db: PirCapabilityDatabase;
  query: BlindedPirQuery;
  serverSigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<PirResponse> {
  const { db, query, serverSigner, pqcSigner } = params;

  if (query.blindedVector.length !== db.totalSkills) {
    throw new Error("Query vector dimension mismatch with database");
  }

  // Inner product: sum(query[i] * db.authorizedBitmask[i]) mod 65536
  let innerProduct = 0;
  for (let i = 0; i < db.totalSkills; i++) {
    const qVal = parseInt(query.blindedVector[i]!, 16);
    const dbVal = db.authorizedBitmask[i]!;
    innerProduct = (innerProduct + qVal * dbVal) % 65536;
  }

  const evaluatedAt = Date.now();
  const encryptedResultHex = innerProduct.toString(16).padStart(4, "0");

  const canonicalPayload = JSON.stringify({
    queryId: query.queryId,
    dbCommitment: db.dbCommitment,
    encryptedResultHex,
    evaluatedAt,
  });

  const signatureHex = await signPayload(canonicalPayload, serverSigner.privateKey);

  let pqcSignatureHex: string | undefined = undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(canonicalPayload, pqcSigner.privateKeyHex, "ML-DSA-65");
  }

  return {
    queryId: query.queryId,
    encryptedResultHex,
    serverProof: {
      dbCommitment: db.dbCommitment,
      evaluatedAt,
      signatureHex,
      serverPublicKeyHex: serverSigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Decrypts the PIR response to reveal whether the requested skill is authorized.
 */
export async function decryptPirResponse(params: {
  response: PirResponse;
  db: PirCapabilityDatabase;
  targetSkillIndex: number;
  blindingKey: Buffer;
}): Promise<{ authorized: boolean; verified: boolean }> {
  const { response, db, targetSkillIndex, blindingKey } = params;

  // 1. Verify server proof
  const canonicalPayload = JSON.stringify({
    queryId: response.queryId,
    dbCommitment: db.dbCommitment,
    encryptedResultHex: response.encryptedResultHex,
    evaluatedAt: response.serverProof.evaluatedAt,
  });

  const classicalOk = await verifySignature(
    canonicalPayload,
    response.serverProof.signatureHex,
    response.serverProof.serverPublicKeyHex
  );

  let pqcOk = true;
  if (response.serverProof.pqcSignatureHex && response.serverProof.pqcPublicKeyHex) {
    pqcOk = await verifyMLDSA(
      canonicalPayload,
      response.serverProof.pqcSignatureHex,
      response.serverProof.pqcPublicKeyHex,
      "ML-DSA-65"
    );
  }

  if (!classicalOk || !pqcOk) {
    return { authorized: false, verified: false };
  }

  // 2. Unblind response
  const evaluatedInnerProduct = parseInt(response.encryptedResultHex, 16);

  // Compute expected mask sum: sum(mask[i] * db.authorizedBitmask[i])
  let maskSum = 0;
  for (let i = 0; i < db.totalSkills; i++) {
    const randomMask = createHash("sha256")
      .update(blindingKey)
      .update(Buffer.from([i]))
      .digest();
    maskSum = (maskSum + (randomMask[0]! % 256) * db.authorizedBitmask[i]!) % 65536;
  }

  const unblinded = (evaluatedInnerProduct - maskSum + 65536) % 65536;
  // If target skill was authorized, unblinded value will be 1; otherwise 0
  const isAuthorized = unblinded === 1;

  return { authorized: isAuthorized, verified: true };
}
