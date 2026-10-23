/**
 * Process-local trustee directory prototype for isolated rule tests.
 *
 * This does not resolve DID documents, verify X.509 chains, or persist across
 * instances. The public trustee and quorum API routes remain unavailable until
 * those trust and durability requirements are implemented.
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
export async function resolveTrusteeDID(did: string, consortiumId?: string): Promise<QuorumTrustee | null> {
  try {
    const persisted = await loadActiveTrustee({ did, consortiumId });
    if (persisted) {
      return {
        trusteeId: persisted.did,
        name: persisted.name,
        publicKey: persisted.publicKeyHex,
        role: persisted.role,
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

  const now = Math.floor(Date.now() / 1000);
  if (trustee.expiresAt <= now) {
    return null;
  }

  return {
    trusteeId: trustee.did,
    name: trustee.name,
    publicKey: trustee.publicKeyHex,
    role: trustee.role,
  };
}

/**
 * Adds a test/development trustee record to this process only.
 */
export function validateTrusteeEnrollment(doc: Omit<TrusteeDocument, "enrolledAt" | "status">): void {
  if (!doc.did.startsWith("did:") || !doc.name.trim() || !doc.role.trim()) {
    throw new Error("Trustee records require a DID-shaped identifier, name, and role.");
  }
  if (!/^[0-9a-f]{64}$/i.test(doc.publicKeyHex) || /^0{64}$/i.test(doc.publicKeyHex)) {
    throw new Error("Trustee public keys must be exactly 32 bytes of hexadecimal data.");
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
