/**
 * Cross-Consortium Verifiable Capability Transference & Inter-Tenant Passport Bridges — Phase 18
 *
 * Implements:
 * 1. Bilateral sovereign consortium bridges with scoped capability translation
 * 2. Dual-notary co-signing (Home origin notary + Foreign ingress notary)
 * 3. Monotonic expiration clamping and capability attenuation
 * 4. Classical Ed25519 and Post-Quantum ML-DSA-65 cross-consortium endorsements
 * 5. Deterministic CAS anchoring of inter-consortium bridge tokens
 */

import { createHash } from "node:crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { putCasBlob } from "./cas-storage";

export type BridgeSignerType = "ED25519" | "PQC_MLDSA_65";

export interface BilateralConsortiumBridgePolicy {
  bridgeId: string;
  homeConsortiumId: string;
  foreignConsortiumId: string;
  capabilityMapping: Record<string, string>; // homeCapability -> foreignCapability
  maxBridgedTtlSeconds: number;
  allowedIssuers: string[]; // DIDs authorized to cross bridge
  homeNotaryDid: string;
  foreignNotaryDid: string;
}

export interface NotaryEndorsement {
  notaryDid: string;
  signerType: BridgeSignerType;
  publicKey: string; // hex
  signature: string; // hex
  signedAt: string;
}

export interface BridgedPassportToken {
  bridgeId: string;
  homePassportJti: string;
  homeIssuerDid: string;
  subjectDid: string;
  homeConsortiumId: string;
  foreignConsortiumId: string;
  bridgedCapabilities: string[];
  issuedAt: string;
  expiresAt: string;
  homeRevocationEpoch: number;
  homeNotaryEndorsement: NotaryEndorsement;
  foreignNotaryEndorsement: NotaryEndorsement;
  casUri?: string;
}

/**
 * Computes deterministic canonical digest for signing bridged passport claims.
 */
function computeBridgeDigest(claims: {
  bridgeId: string;
  homePassportJti: string;
  homeIssuerDid: string;
  subjectDid: string;
  homeConsortiumId: string;
  foreignConsortiumId: string;
  bridgedCapabilities: string[];
  issuedAt: string;
  expiresAt: string;
  homeRevocationEpoch: number;
}): string {
  const sortedCaps = [...claims.bridgedCapabilities].sort().join(",");
  const canonical = [
    claims.bridgeId,
    claims.homePassportJti,
    claims.homeIssuerDid,
    claims.subjectDid,
    claims.homeConsortiumId,
    claims.foreignConsortiumId,
    sortedCaps,
    claims.issuedAt,
    claims.expiresAt,
    claims.homeRevocationEpoch.toString(),
  ].join("|");

  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Bridges an authentic agent passport from a home consortium into a foreign consortium.
 */
export async function bridgePassportAcrossConsortiums(params: {
  homePassport: {
    jti: string;
    issuer: string;
    sub: string;
    capabilities: string[];
    expiresAt: string | number;
    revocationEpoch?: number;
  };
  policy: BilateralConsortiumBridgePolicy;
  currentTime?: number;
  homeNotarySigner: {
    signerType: BridgeSignerType;
    publicKey: string; // hex
    privateKey: Uint8Array | string; // Uint8Array for Ed25519, hex string for PQC ML-DSA
  };
  foreignNotarySigner: {
    signerType: BridgeSignerType;
    publicKey: string; // hex
    privateKey: Uint8Array | string; // Uint8Array for Ed25519, hex string for PQC ML-DSA
  };
  anchorToCas?: boolean;
}): Promise<BridgedPassportToken> {
  const now = params.currentTime ?? Date.now();

  // 1. Issuer Authorization Gate
  if (!params.policy.allowedIssuers.includes(params.homePassport.issuer)) {
    throw new Error(
      `Issuer ${params.homePassport.issuer} is not authorized for consortium bridge ${params.policy.bridgeId}.`
    );
  }

  // 2. Temporal Bounds Validation & Clamping
  const homeExpMs = typeof params.homePassport.expiresAt === "number"
    ? params.homePassport.expiresAt
    : new Date(params.homePassport.expiresAt).getTime();

  if (homeExpMs <= now) {
    throw new Error("Home passport is expired; cannot bridge across consortiums.");
  }

  const maxBridgeExpMs = now + params.policy.maxBridgedTtlSeconds * 1000;
  const clampedExpMs = Math.min(homeExpMs, maxBridgeExpMs);

  const issuedAt = new Date(now).toISOString();
  const expiresAt = new Date(clampedExpMs).toISOString();

  // 3. Strict Capability Attenuation & Translation
  const bridgedCaps: string[] = [];
  for (const cap of params.homePassport.capabilities) {
    const mapped = params.policy.capabilityMapping[cap];
    if (mapped) {
      bridgedCaps.push(mapped);
    }
  }

  if (bridgedCaps.length === 0) {
    throw new Error("No authorized capabilities could be mapped across consortium bridge.");
  }

  const homeRevocationEpoch = params.homePassport.revocationEpoch ?? 1;

  // 4. Compute Canonical Bridge Digest
  const digest = computeBridgeDigest({
    bridgeId: params.policy.bridgeId,
    homePassportJti: params.homePassport.jti,
    homeIssuerDid: params.homePassport.issuer,
    subjectDid: params.homePassport.sub,
    homeConsortiumId: params.policy.homeConsortiumId,
    foreignConsortiumId: params.policy.foreignConsortiumId,
    bridgedCapabilities: bridgedCaps,
    issuedAt,
    expiresAt,
    homeRevocationEpoch,
  });

  // 5. Dual Notary Co-Signing
  // A. Home Notary Endorsement
  let homeSig: string;
  if (params.homeNotarySigner.signerType === "PQC_MLDSA_65") {
    const pkHex = typeof params.homeNotarySigner.privateKey === "string"
      ? params.homeNotarySigner.privateKey
      : Buffer.from(params.homeNotarySigner.privateKey).toString("hex");
    homeSig = await signMLDSA(digest, pkHex, "ML-DSA-65");
  } else {
    homeSig = await signPayload(digest, params.homeNotarySigner.privateKey);
  }

  const homeNotaryEndorsement: NotaryEndorsement = {
    notaryDid: params.policy.homeNotaryDid,
    signerType: params.homeNotarySigner.signerType,
    publicKey: params.homeNotarySigner.publicKey,
    signature: homeSig,
    signedAt: issuedAt,
  };

  // B. Foreign Ingress Notary Endorsement
  let foreignSig: string;
  if (params.foreignNotarySigner.signerType === "PQC_MLDSA_65") {
    const pkHex = typeof params.foreignNotarySigner.privateKey === "string"
      ? params.foreignNotarySigner.privateKey
      : Buffer.from(params.foreignNotarySigner.privateKey).toString("hex");
    foreignSig = await signMLDSA(digest, pkHex, "ML-DSA-65");
  } else {
    foreignSig = await signPayload(digest, params.foreignNotarySigner.privateKey);
  }

  const foreignNotaryEndorsement: NotaryEndorsement = {
    notaryDid: params.policy.foreignNotaryDid,
    signerType: params.foreignNotarySigner.signerType,
    publicKey: params.foreignNotarySigner.publicKey,
    signature: foreignSig,
    signedAt: issuedAt,
  };

  const bridgedToken: BridgedPassportToken = {
    bridgeId: params.policy.bridgeId,
    homePassportJti: params.homePassport.jti,
    homeIssuerDid: params.homePassport.issuer,
    subjectDid: params.homePassport.sub,
    homeConsortiumId: params.policy.homeConsortiumId,
    foreignConsortiumId: params.policy.foreignConsortiumId,
    bridgedCapabilities: bridgedCaps,
    issuedAt,
    expiresAt,
    homeRevocationEpoch,
    homeNotaryEndorsement,
    foreignNotaryEndorsement,
  };

  if (params.anchorToCas !== false) {
    try {
      const casRef = await putCasBlob(JSON.stringify(bridgedToken, null, 2), {
        contentType: "application/json",
        cloudPush: false,
      });
      bridgedToken.casUri = casRef.uri;
    } catch (err) {
      console.warn("[CONSORTIUM-BRIDGE] CAS anchor warning:", err);
    }
  }

  return bridgedToken;
}

/**
 * Cryptographically verifies a bridged inter-consortium passport token.
 */
export async function verifyBridgedPassportToken(
  token: BridgedPassportToken,
  options?: {
    expectedBridgeId?: string;
    expectedForeignConsortiumId?: string;
    currentTime?: number;
    homeNotaryPublicKey?: string;
    foreignNotaryPublicKey?: string;
  }
): Promise<{
  valid: boolean;
  reason?: string;
  bridgedCapabilities?: string[];
}> {
  const now = options?.currentTime ?? Date.now();

  // 1. Expiration check
  if (new Date(token.expiresAt).getTime() <= now) {
    return { valid: false, reason: "Bridged passport token has expired." };
  }

  // 2. Consortium routing check
  if (options?.expectedBridgeId && token.bridgeId !== options.expectedBridgeId) {
    return { valid: false, reason: `Bridge ID mismatch: expected ${options.expectedBridgeId}, got ${token.bridgeId}.` };
  }
  if (options?.expectedForeignConsortiumId && token.foreignConsortiumId !== options.expectedForeignConsortiumId) {
    return { valid: false, reason: `Foreign consortium mismatch: expected ${options.expectedForeignConsortiumId}.` };
  }

  // 3. Re-compute digest
  const digest = computeBridgeDigest({
    bridgeId: token.bridgeId,
    homePassportJti: token.homePassportJti,
    homeIssuerDid: token.homeIssuerDid,
    subjectDid: token.subjectDid,
    homeConsortiumId: token.homeConsortiumId,
    foreignConsortiumId: token.foreignConsortiumId,
    bridgedCapabilities: token.bridgedCapabilities,
    issuedAt: token.issuedAt,
    expiresAt: token.expiresAt,
    homeRevocationEpoch: token.homeRevocationEpoch,
  });

  // 4. Verify Home Notary Signature
  const homePubKey = options?.homeNotaryPublicKey ?? token.homeNotaryEndorsement.publicKey;
  let homeValid = false;
  if (token.homeNotaryEndorsement.signerType === "PQC_MLDSA_65") {
    try {
      homeValid = await verifyMLDSA(digest, token.homeNotaryEndorsement.signature, homePubKey, "ML-DSA-65");
    } catch {
      homeValid = false;
    }
  } else {
    try {
      homeValid = await verifySignature(digest, token.homeNotaryEndorsement.signature, homePubKey);
    } catch {
      homeValid = false;
    }
  }

  if (!homeValid) {
    return { valid: false, reason: "Invalid Home Notary signature on bridged token." };
  }

  // 5. Verify Foreign Notary Signature
  const foreignPubKey = options?.foreignNotaryPublicKey ?? token.foreignNotaryEndorsement.publicKey;
  let foreignValid = false;
  if (token.foreignNotaryEndorsement.signerType === "PQC_MLDSA_65") {
    try {
      foreignValid = await verifyMLDSA(digest, token.foreignNotaryEndorsement.signature, foreignPubKey, "ML-DSA-65");
    } catch {
      foreignValid = false;
    }
  } else {
    try {
      foreignValid = await verifySignature(digest, token.foreignNotaryEndorsement.signature, foreignPubKey);
    } catch {
      foreignValid = false;
    }
  }

  if (!foreignValid) {
    return { valid: false, reason: "Invalid Foreign Ingress Notary signature on bridged token." };
  }

  return {
    valid: true,
    bridgedCapabilities: token.bridgedCapabilities,
  };
}
