/**
 * Trustee lookup plus a process-local enrollment map for isolated rule tests.
 *
 * Production resolution reads the durable consortium registry and fails closed
 * when that lookup is unavailable. This module still does not resolve external
 * DID documents, verify X.509 chains, or establish hardware-backed custody.
 * Production trustee and quorum routes use their durable stores, not this map.
 */
import type { QuorumTrustee } from "./quorum";
import { loadActiveTrustee } from "./consortium-registry-store";

export interface TrusteeDocument {
  did: string;
  name: string;
  role: string;
  publicKeyHex: string;
  enrolledAt: number;
  expiresAt: number;
  status: "PENDING_VERIFICATION" | "ACTIVE" | "SUSPENDED" | "REVOKED";
  tenantId?: string;
  certFingerprint?: string;
  /** Claimed signer mechanism; hardware backing is not verified by the current runtime. */
  signerType?: "ED25519_RAW" | "WEBAUTHN_FIDO2" | "CLOUD_HSM" | "PKCS11" | "PQC_MLDSA" | "HYBRID_COMPOSITE";
  /** Credential algorithm */
  algorithm?: "Ed25519" | "ES256" | "RS256" | "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87" | "HYBRID_ED25519_MLDSA44" | "HYBRID_ECDSA_MLDSA65" | "HYBRID_ED25519_MLDSA87";
  /** WebAuthn / FIDO2 credential identifier */
  credentialId?: string;
  /** Cloud HSM / KMS Key ARN */
  hsmKeyArn?: string;
  /** Whether biometric/PIN user verification (UV flag) is mandatory */
  requireUserVerification?: boolean;
  /** Post-Quantum (FIPS 204 ML-DSA) public key in hex */
  pqcPublicKeyHex?: string;
  /** Quantum security posture of the trustee */
  quantumSecurityLevel?: "CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT";
}

// Isolated test/development state only; never a production trust source.
const dynamicTrusteeMap = new Map<string, TrusteeDocument>();

/**
 * Looks up a previously enrolled DID string in the process-local test map.
 */
export async function resolveTrusteeDID(did: string, consortiumId?: string): Promise<TrusteeDocument | null> {
  try {
    const persisted = await loadActiveTrustee({ did, consortiumId });
    if (persisted) {
      return {
        did: persisted.did,
        name: persisted.name,
        role: persisted.role,
        publicKeyHex: persisted.publicKeyHex,
        enrolledAt: 0,
        expiresAt: persisted.expiresAt,
        status: "ACTIVE",
        signerType: "ED25519_RAW",
        algorithm: "Ed25519",
      };
    }
  } catch {
    // Never fall back to process-local trustee state in production.
    if (process.env.NODE_ENV === "production") return null;
  }

  if (process.env.NODE_ENV === "production") return null;
  const trustee = dynamicTrusteeMap.get(did);
  if (!trustee || trustee.status !== "ACTIVE") {
    return null;
  }
  if (consortiumId && trustee.tenantId !== consortiumId) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (trustee.expiresAt <= now) {
    return null;
  }

  return { ...trustee };
}

/**
 * Adds a test/development trustee record to this process only.
 */
export function validateTrusteeEnrollment(doc: Omit<TrusteeDocument, "enrolledAt" | "status">): void {
  if (!doc.did.startsWith("did:") || !doc.name.trim() || !doc.role.trim()) {
    throw new Error("Trustee records require a DID-shaped identifier, name, and role.");
  }
  const keyHex = doc.publicKeyHex;
  const isEd25519Key = /^[0-9a-f]{64}$/i.test(keyHex) && !/^0{64}$/i.test(keyHex);
  const isRawP256Key = doc.signerType === "WEBAUTHN_FIDO2" && /^04[0-9a-f]{128}$/i.test(keyHex);
  if (!isEd25519Key && !isRawP256Key) {
    throw new Error("Trustee keys must be a non-zero 32-byte Ed25519 key or a 65-byte uncompressed P-256 key registered for WebAuthn.");
  }
  if ((doc.signerType === "PQC_MLDSA" || doc.signerType === "HYBRID_COMPOSITE") &&
      (!doc.pqcPublicKeyHex || !/^(?:[0-9a-f]{2})+$/i.test(doc.pqcPublicKeyHex))) {
    throw new Error("PQC trustee records require a registered hexadecimal ML-DSA public key.");
  }
  if (doc.signerType === "CLOUD_HSM" && !doc.hsmKeyArn?.trim()) {
    throw new Error("Cloud HSM trustee records require a registered key identifier.");
  }
  if (doc.signerType === "WEBAUTHN_FIDO2" && doc.publicKeyHex.length !== 130) {
    throw new Error("WebAuthn trustee records require a raw 65-byte P-256 public key.");
  }
  if (!Number.isSafeInteger(doc.expiresAt) || doc.expiresAt <= Math.floor(Date.now() / 1000)) {
    throw new Error("Trustee expiry must be a future Unix timestamp in seconds.");
  }
}

export function enrollTrustee(doc: Omit<TrusteeDocument, "enrolledAt" | "status">): TrusteeDocument {
  validateTrusteeEnrollment(doc);

  const enrolled: TrusteeDocument = {
    ...doc,
    enrolledAt: Math.floor(Date.now() / 1000),
    status: "ACTIVE",
  };
  dynamicTrusteeMap.set(enrolled.did, enrolled);
  return enrolled;
}

/**
 * Lists all currently active and eligible trustees.
 */
export function listActiveTrustees(tenantId?: string): TrusteeDocument[] {
  const now = Math.floor(Date.now() / 1000);
  return Array.from(dynamicTrusteeMap.values()).filter((t) => {
    if (t.status !== "ACTIVE" || t.expiresAt <= now) return false;
    if (tenantId && t.tenantId && t.tenantId !== tenantId) return false;
    return true;
  });
}

/**
 * Returns a Map of QuorumTrustee compatible with the Quorum engine.
 */
export function getTrusteePoolMap(tenantId?: string): Map<string, QuorumTrustee> {
  const map = new Map<string, QuorumTrustee>();
  for (const doc of listActiveTrustees(tenantId)) {
    map.set(doc.did, {
      trusteeId: doc.did,
      name: doc.name,
      publicKey: doc.publicKeyHex,
      role: doc.role,
    });
  }
  return map;
}
