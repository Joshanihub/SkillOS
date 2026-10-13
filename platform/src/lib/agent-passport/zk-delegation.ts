/**
 * Blinded / Zero-Knowledge Delegation Engine — Phase 1
 *
 * Enables privacy-preserving sub-agent capability delegation.
 * When an agent delegates a sub-task to an external or untrusted third-party tool,
 * it blinds the tenant and user identifier with a cryptographic commitment
 * (SHA-256 with an ephemeral blinding salt), while generating a verifiable
 * delegation proof that binds the blinded subject to the parent passport.
 */

import { createHash, randomBytes } from "node:crypto";
import { signPayload, verifySignature, getOrCreateSigningKey, sha256 } from "./crypto";
import type { PassportClaims } from "./types";

export interface BlindedSubjectCommitment {
  blindedSubject: string; // Hex commitment: H(subject || salt)
  blindingSalt: string;    // Kept private by delegator
}

export interface BlindedDelegationToken {
  version: "zk-v1";
  parentJti: string;
  blindedSubject: string;
  audience: string;
  capabilities: string[];
  resources: string[];
  issuedAt: number;
  expiresAt: number;
  signature: string;
  signingKeyId: string;
}

/**
 * Creates a cryptographic commitment over a sensitive subject ID.
 */
export function createBlindedCommitment(subject: string): BlindedSubjectCommitment {
  const salt = randomBytes(32).toString("hex");
  const commitment = createHash("sha256").update(`${subject}:${salt}`).digest("hex");
  return {
    blindedSubject: commitment,
    blindingSalt: salt,
  };
}

/**
 * Verifies that a blinded commitment matches a given subject and salt.
 */
export function verifyBlindedCommitment(
  subject: string,
  salt: string,
  expectedCommitment: string
): boolean {
  const recomputed = createHash("sha256").update(`${subject}:${salt}`).digest("hex");
  return recomputed.toLowerCase() === expectedCommitment.toLowerCase();
}

/**
 * Issues a privacy-preserving blinded delegation token.
 */
export async function issueBlindedDelegationToken(params: {
  parentClaims: PassportClaims;
  capabilities: string[];
  resources: string[];
  targetAudience: string;
  validitySeconds?: number;
}): Promise<{
  token: BlindedDelegationToken;
  commitment: BlindedSubjectCommitment;
}> {
  const { parentClaims, capabilities, resources, targetAudience, validitySeconds = 3600 } = params;

  // 1. Monotonic capability check: child capabilities must be subset of parent
  for (const cap of capabilities) {
    if (!parentClaims.capabilities.includes(cap) && !parentClaims.capabilities.includes("*")) {
      throw new Error(`Delegation escalation denied: capability '${cap}' not in parent passport.`);
    }
  }

  // 2. Generate blinding commitment for the subject
  const commitment = createBlindedCommitment(parentClaims.sub);

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = Math.min(now + validitySeconds, parentClaims.exp);

  const tokenData = {
    version: "zk-v1" as const,
    parentJti: parentClaims.jti,
    blindedSubject: commitment.blindedSubject,
    audience: targetAudience,
    capabilities,
    resources,
    issuedAt: now,
    expiresAt,
  };

  const serialized = JSON.stringify(tokenData, Object.keys(tokenData).sort());
  const signingKey = await getOrCreateSigningKey();
  const signature = await signPayload(serialized, signingKey.privateKey);

  const token: BlindedDelegationToken = {
    ...tokenData,
    signature,
    signingKeyId: signingKey.id,
  };

  return { token, commitment };
}

/**
 * Verifies a blinded delegation token's validity, signature, and expiration
 * without requiring the underlying subject identity.
 */
export async function verifyBlindedDelegationToken(
  token: BlindedDelegationToken,
  publicKey: string
): Promise<{ valid: boolean; reason?: string }> {
  const now = Math.floor(Date.now() / 1000);

  if (token.expiresAt < now) {
    return { valid: false, reason: "Blinded delegation token has expired." };
  }

  const { signature, signingKeyId, ...tokenData } = token;
  const serialized = JSON.stringify(tokenData, Object.keys(tokenData).sort());

  const isValidSig = await verifySignature(serialized, signature, publicKey);
  if (!isValidSig) {
    return { valid: false, reason: "Cryptographic signature verification failed." };
  }

  return { valid: true };
}
