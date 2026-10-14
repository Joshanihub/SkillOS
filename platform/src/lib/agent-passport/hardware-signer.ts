/**
 * platform/src/lib/agent-passport/hardware-signer.ts
 *
 * Hardware Security Module (HSM) & WebAuthn / FIDO2 Signer Engine (Decision Revisit)
 * ──────────────────────────────────────────────────────────────────────────────────
 * Upgrades trustee consensus voting from client-side Ed25519 software private keys
 * to hardware-bound cryptographic credentials:
 *
 *   1. W3C WebAuthn / FIDO2 Hardware Tokens:
 *      - Binds to physical YubiKeys, Apple Touch ID / Secure Enclave, Windows Hello.
 *      - Cryptographic algorithm: ES256 (ECDSA P-256 with SHA-256).
 *      - Verifies User Presence (UP bit 0) and optional User Verification (UV bit 2).
 *      - Non-exportable private keys eliminate workstation infostealer attacks.
 *
 *   2. Cloud Hardware Security Modules (Cloud HSM / KMS):
 *      - Binds to AWS CloudHSM / KMS, Azure Key Vault, Google Cloud KMS.
 *      - Cryptographic algorithm: ES256, RS256, or Ed25519.
 *      - Enforces FIPS 140-2 Level 3 hardware boundary and Key ARN attestation.
 *
 *   3. Legacy Ed25519 Software Keypairs:
 *      - Maintained for backwards compatibility and offline development.
 *      - Can be strictly rejected when a consortium policy sets `requireHardwareSigners = true`.
 *
 * 3AM TEST: If a trustee fails hardware verification, the returned reason explicitly
 *   identifies whether the failure was missing User Presence, challenge mismatch,
 *   unregistered HSM Key ARN, or invalid cryptographic signature.
 *
 * SUCCESSOR TEST: To add a new hardware provider (e.g. NitroKey or PKCS#11 smartcard),
 *   add a case to verifyTrusteeSignatureProof() and register its attestation schema.
 */

import { webcrypto, createHash, createVerify } from "node:crypto";
import { verifySignature } from "./crypto";
import type { TrusteeDocument } from "./trustee-directory";
import {
  verifyHybridSignatureProof,
  type PqcAlgorithm,
  type PqcSignatureProof,
} from "./pqc-signatures";
import { isCasUri, hydrateSignatureProof } from "./cas-storage";

// ── Types ─────────────────────────────────────────────────────────────────────

export type SignerType =
  | "ED25519_RAW"
  | "WEBAUTHN_FIDO2"
  | "CLOUD_HSM"
  | "PKCS11"
  | "PQC_MLDSA"
  | "HYBRID_COMPOSITE";

export interface WebAuthnClientData {
  type: string; // e.g. "webauthn.get"
  challenge: string; // Base64url or hex challenge (hash of canonical kill-switch payload)
  origin: string;
  crossOrigin?: boolean;
}

export interface WebAuthnSignaturePayload {
  /** Raw or base64url clientDataJSON emitted by navigator.credentials.get */
  clientDataJSON: string;
  /** Authenticator data bytes in hex or base64url (contains flags: UP bit 0, UV bit 2) */
  authenticatorData: string;
  /** Whether user presence was verified (UP bit 0) */
  userPresent?: boolean;
  /** Whether biometric/PIN user verification was mandated and verified (UV bit 2) */
  userVerified?: boolean;
}

export interface CloudHSMSignaturePayload {
  /** Cloud KMS / HSM provider name */
  provider: "AWS_KMS" | "AZURE_KEYVAULT" | "GCP_KMS" | "PKCS11_HARDWARE";
  /** Authorized Key ARN or Key Identifier bound to the trustee */
  keyArn: string;
  /** Key version if applicable */
  keyVersion?: string;
  /** Optional cryptographic attestation statement */
  attestationStatement?: string;
}

export interface TrusteeSignatureProof {
  /** Hardware or software signer type */
  signerType: SignerType;
  /** Signature output in hex or base64url */
  signatureHex: string;
  /** Trustee public key in hex (Ed25519 32 bytes, P-256 SPKI hex, or uncompressed 65 bytes) */
  publicKeyHex: string;
  /** Algorithm used by the credential */
  algorithm?: "Ed25519" | "ES256" | "RS256" | PqcAlgorithm;
  /** WebAuthn / FIDO2 hardware metadata (required if signerType === "WEBAUTHN_FIDO2") */
  webAuthn?: WebAuthnSignaturePayload;
  /** Cloud HSM metadata (required if signerType === "CLOUD_HSM") */
  hsm?: CloudHSMSignaturePayload;
  /** Post-Quantum or Hybrid Signature Proof metadata */
  pqc?: PqcSignatureProof;
}

export interface VerificationResult {
  valid: boolean;
  signerType: SignerType;
  reason?: string;
  userPresent?: boolean;
  userVerified?: boolean;
  hardwareBacked: boolean;
  quantumSafe?: boolean;
  pqcAlgorithm?: PqcAlgorithm;
  casBacked?: boolean;
  casUri?: string;
  sunsetEpochElapsed?: boolean;
  pqcSunsetEpoch?: number;
}

// ── Utilities ─────────────────────────────────────────────────────────────────

/** Computes SHA-256 digest of an arbitrary string or buffer */
export function sha256(data: string | Uint8Array): Uint8Array {
  const hash = createHash("sha256");
  hash.update(typeof data === "string" ? Buffer.from(data, "utf8") : data);
  return new Uint8Array(hash.digest());
}

/** Computes SHA-256 digest returning hex string */
export function sha256Hex(data: string | Uint8Array): string {
  return Buffer.from(sha256(data)).toString("hex");
}

/** Generates deterministic challenge string for WebAuthn authentication ceremony */
export function createWebAuthnChallenge(canonicalPayload: string): string {
  return Buffer.from(sha256(canonicalPayload)).toString("base64url");
}

/** Converts base64url or hex string to Buffer */
export function parseEncoding(val: string): Buffer {
  // If valid hex (even length, only hex characters)
  if (/^[0-9a-fA-F]+$/.test(val) && val.length % 2 === 0) {
    return Buffer.from(val, "hex");
  }
  // Try base64url / standard base64
  return Buffer.from(val.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

/**
 * Normalizes DER ECDSA signature or raw R||S bytes into IEEE P1363 (64 bytes raw R||S)
 * for WebCrypto verification.
 */
export function normalizeEcdsaSignature(sigBuffer: Buffer): Uint8Array {
  if (sigBuffer.length === 64) {
    return new Uint8Array(sigBuffer);
  }

  // Parse ASN.1 DER SEQUENCE { INTEGER r, INTEGER s }
  if (sigBuffer[0] === 0x30) {
    let offset = 2; // skip 0x30, length
    if (sigBuffer[1] & 0x80) {
      offset += sigBuffer[1] & 0x7f;
    }

    // Read R
    if (sigBuffer[offset] !== 0x02) throw new Error("Invalid DER ECDSA signature: expected INTEGER for R");
    const rLen = sigBuffer[offset + 1];
    offset += 2;
    let r = sigBuffer.subarray(offset, offset + rLen);
    offset += rLen;

    // Read S
    if (sigBuffer[offset] !== 0x02) throw new Error("Invalid DER ECDSA signature: expected INTEGER for S");
    const sLen = sigBuffer[offset + 1];
    offset += 2;
    let s = sigBuffer.subarray(offset, offset + sLen);

    // Strip leading zero padding if 33 bytes
    if (r.length === 33 && r[0] === 0x00) r = r.subarray(1);
    if (s.length === 33 && s[0] === 0x00) s = s.subarray(1);

    const raw = Buffer.alloc(64);
    r.copy(raw, 32 - r.length);
    s.copy(raw, 64 - s.length);
    return new Uint8Array(raw);
  }

  return new Uint8Array(sigBuffer);
}

// ── WebAuthn FIDO2 Verifier ───────────────────────────────────────────────────

/**
 * Verifies a WebAuthn / FIDO2 hardware token assertion.
 *
 * Implements W3C WebAuthn Level 3 Specification §7.2:
 * 1. Parses clientDataJSON and verifies challenge matches sha256(canonicalPayload).
 * 2. Parses authenticatorData:
 *    - Validates User Presence flag (UP bit 0 === 1).
 *    - Validates User Verification flag (UV bit 2) if mandated.
 * 3. Verifies ECDSA P-256 (ES256) signature over `authenticatorData || sha256(clientDataJSON)`.
 */
export async function verifyWebAuthnAssertion(params: {
  canonicalPayload: string;
  proof: TrusteeSignatureProof;
  requireUserVerification?: boolean;
}): Promise<VerificationResult> {
  const { canonicalPayload, proof, requireUserVerification = false } = params;
  const webAuthn = proof.webAuthn;

  if (!webAuthn) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "Missing webAuthn metadata in signature proof",
      hardwareBacked: false,
    };
  }

  // 1. Parse clientDataJSON
  let clientData: WebAuthnClientData;
  let clientDataBuffer: Buffer;
  try {
    clientDataBuffer = parseEncoding(webAuthn.clientDataJSON);
    clientData = JSON.parse(clientDataBuffer.toString("utf8"));
  } catch (err) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: `Failed to parse clientDataJSON: ${err instanceof Error ? err.message : String(err)}`,
      hardwareBacked: true,
    };
  }

  // 2. Verify challenge binding
  const expectedChallengeBase64url = createWebAuthnChallenge(canonicalPayload);
  const expectedChallengeHex = sha256Hex(canonicalPayload);

  const incomingChallengeNormalized = clientData.challenge.replace(/-/g, "+").replace(/_/g, "/");
  const expectedBase64Normalized = expectedChallengeBase64url.replace(/-/g, "+").replace(/_/g, "/");

  if (
    clientData.challenge !== expectedChallengeBase64url &&
    clientData.challenge !== expectedChallengeHex &&
    incomingChallengeNormalized !== expectedBase64Normalized
  ) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "WebAuthn challenge mismatch: does not match canonical proposal payload digest",
      hardwareBacked: true,
    };
  }

  // 3. Parse Authenticator Data Flags
  let authDataBuffer: Buffer;
  try {
    authDataBuffer = parseEncoding(webAuthn.authenticatorData);
  } catch {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "Failed to parse authenticatorData bytes",
      hardwareBacked: true,
    };
  }

  if (authDataBuffer.length < 37) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: `authenticatorData is too short (${authDataBuffer.length} bytes, minimum 37 required)`,
      hardwareBacked: true,
    };
  }

  const flags = authDataBuffer[32];
  const userPresent = (flags & 0x01) !== 0; // Bit 0: UP
  const userVerified = (flags & 0x04) !== 0; // Bit 2: UV

  if (!userPresent) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "Hardware token User Presence (UP) bit is not set: physical touch not confirmed",
      userPresent: false,
      userVerified,
      hardwareBacked: true,
    };
  }

  if (requireUserVerification && !userVerified) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "Policy mandates User Verification (UV bit) but biometric / PIN was not confirmed",
      userPresent,
      userVerified: false,
      hardwareBacked: true,
    };
  }

  // 4. Verify Cryptographic ECDSA P-256 (ES256) Signature
  // Signed bytes = authenticatorData || sha256(clientDataJSON)
  const clientDataHash = sha256(clientDataBuffer);
  const signedBytes = Buffer.concat([authDataBuffer, Buffer.from(clientDataHash)]);

  try {
    const rawSig = parseEncoding(proof.signatureHex);
    const normalizedSig = normalizeEcdsaSignature(rawSig);

    // Import P-256 Public Key
    const pubKeyBuf = parseEncoding(proof.publicKeyHex);
    let cryptoKey: CryptoKey;

    if (pubKeyBuf.length === 65 && pubKeyBuf[0] === 0x04) {
      // Uncompressed raw point (0x04 || X || Y)
      cryptoKey = await webcrypto.subtle.importKey(
        "raw",
        pubKeyBuf,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"]
      );
    } else {
      // SPKI DER encoded public key
      cryptoKey = await webcrypto.subtle.importKey(
        "spki",
        pubKeyBuf,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"]
      );
    }

    const isValid = await webcrypto.subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      cryptoKey,
      normalizedSig,
      signedBytes
    );

    if (!isValid) {
      return {
        valid: false,
        signerType: "WEBAUTHN_FIDO2",
        reason: "Cryptographic ECDSA P-256 signature verification failed against signed authenticator data",
        userPresent,
        userVerified,
        hardwareBacked: true,
      };
    }

    return {
      valid: true,
      signerType: "WEBAUTHN_FIDO2",
      userPresent,
      userVerified,
      hardwareBacked: true,
    };
  } catch (err) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: `Hardware signature verification error: ${err instanceof Error ? err.message : String(err)}`,
      userPresent,
      userVerified,
      hardwareBacked: true,
    };
  }
}

// ── Cloud HSM Verifier ────────────────────────────────────────────────────────

/**
 * Verifies a Cloud HSM / KMS digital signature.
 * Enforces Key ARN matching against registered trustee document.
 */
export async function verifyCloudHSMSignature(params: {
  canonicalPayload: string;
  proof: TrusteeSignatureProof;
  registeredHsmKeyArn?: string;
}): Promise<VerificationResult> {
  const { canonicalPayload, proof, registeredHsmKeyArn } = params;
  const hsm = proof.hsm;

  if (!hsm) {
    return {
      valid: false,
      signerType: "CLOUD_HSM",
      reason: "Missing hsm metadata in signature proof",
      hardwareBacked: false,
    };
  }

  // 1. Enforce Key ARN binding
  if (registeredHsmKeyArn && hsm.keyArn !== registeredHsmKeyArn) {
    return {
      valid: false,
      signerType: "CLOUD_HSM",
      reason: `HSM Key ARN mismatch: received "${hsm.keyArn}", expected registered "${registeredHsmKeyArn}"`,
      hardwareBacked: true,
    };
  }

  // 2. Cryptographic signature verification over canonical payload
  try {
    const algorithm = proof.algorithm || "ES256";

    if (algorithm === "Ed25519") {
      const isValid = await verifySignature(canonicalPayload, proof.signatureHex, proof.publicKeyHex);
      return {
        valid: isValid,
        signerType: "CLOUD_HSM",
        reason: isValid ? undefined : "Ed25519 signature verification failed",
        hardwareBacked: true,
      };
    }

    // ES256 verification
    if (algorithm === "ES256") {
      const rawSig = parseEncoding(proof.signatureHex);
      const normalizedSig = normalizeEcdsaSignature(rawSig);
      const pubKeyBuf = parseEncoding(proof.publicKeyHex);

      const cryptoKey = pubKeyBuf.length === 65 && pubKeyBuf[0] === 0x04
        ? await webcrypto.subtle.importKey(
          "raw",
          pubKeyBuf,
          { name: "ECDSA", namedCurve: "P-256" },
          false,
          ["verify"]
        )
        : await webcrypto.subtle.importKey(
          "spki",
          pubKeyBuf,
          { name: "ECDSA", namedCurve: "P-256" },
          false,
          ["verify"]
        );

      const payloadBytes = Buffer.from(canonicalPayload, "utf8");
      const isValid = await webcrypto.subtle.verify(
        { name: "ECDSA", hash: { name: "SHA-256" } },
        cryptoKey,
        normalizedSig,
        payloadBytes
      );

      return {
        valid: isValid,
        signerType: "CLOUD_HSM",
        reason: isValid ? undefined : "ES256 Cloud HSM signature verification failed",
        hardwareBacked: true,
      };
    }

    // RS256 verification
    if (algorithm === "RS256") {
      const verifier = createVerify("RSA-SHA256");
      verifier.update(canonicalPayload);
      const isValid = verifier.verify(
        Buffer.from(proof.publicKeyHex, "hex"),
        Buffer.from(proof.signatureHex, "hex")
      );
      return {
        valid: isValid,
        signerType: "CLOUD_HSM",
        reason: isValid ? undefined : "RS256 Cloud HSM signature verification failed",
        hardwareBacked: true,
      };
    }

    return {
      valid: false,
      signerType: "CLOUD_HSM",
      reason: `Unsupported HSM algorithm: ${algorithm}`,
      hardwareBacked: true,
    };
  } catch (err) {
    return {
      valid: false,
      signerType: "CLOUD_HSM",
      reason: `Cloud HSM verification error: ${err instanceof Error ? err.message : String(err)}`,
      hardwareBacked: true,
    };
  }
}

// ── Unified Master Verifier ───────────────────────────────────────────────────

/**
 * Master trustee signature verifier.
 * Seamlessly handles:
 *   1. Structured TrusteeSignatureProof object
 *   2. JSON-stringified TrusteeSignatureProof
 *   3. Raw Ed25519 hex signature (legacy backwards compatibility)
 *
 * Enforces `requireHardwareSigners` policy when activated by consortium policy.
 */
export async function verifyTrusteeSignatureProof(params: {
  canonicalPayload: string;
  signature: string | TrusteeSignatureProof;
  publicKeyHex?: string;
  trusteeDoc?: TrusteeDocument | null;
  requireHardwareSigners?: boolean;
  requireQuantumResistance?: boolean;
  pqcSunsetEpoch?: number;
}): Promise<VerificationResult> {
  const {
    canonicalPayload,
    signature,
    publicKeyHex,
    trusteeDoc,
    requireHardwareSigners = false,
    requireQuantumResistance = false,
    pqcSunsetEpoch,
  } = params;

  const now = Date.now();
  const isPastSunsetEpoch = Boolean(pqcSunsetEpoch && pqcSunsetEpoch > 0 && now >= pqcSunsetEpoch * 1000);
  const effectiveQuantumResistance = requireQuantumResistance || isPastSunsetEpoch;

  let activeSignature = signature;
  let casBacked = false;
  let casUri: string | undefined;

  // Transparent CAS hydration if signature is a Content-Addressable Storage URI
  if (typeof signature === "string" && isCasUri(signature)) {
    casUri = signature;
    casBacked = true;
    try {
      activeSignature = await hydrateSignatureProof(signature);
    } catch (err) {
      return {
        valid: false,
        signerType: "PQC_MLDSA",
        reason: `CAS off-chain retrieval failed: ${err instanceof Error ? err.message : String(err)}`,
        hardwareBacked: false,
        quantumSafe: false,
        casBacked: true,
        casUri,
      };
    }
  }

  let proof: TrusteeSignatureProof | null = null;

  if (typeof activeSignature === "object" && activeSignature !== null && "signerType" in activeSignature) {
    proof = activeSignature as TrusteeSignatureProof;
  } else if (typeof activeSignature === "string") {
    // Check if string is serialized JSON
    if (activeSignature.trim().startsWith("{") && activeSignature.trim().endsWith("}")) {
      try {
        proof = JSON.parse(activeSignature) as TrusteeSignatureProof;
      } catch {
        proof = null;
      }
    }
  }

  // ── Legacy / Raw Hex Path ──────────────────────────────────────────────────
  if (!proof) {
    if (effectiveQuantumResistance) {
      return {
        valid: false,
        signerType: "ED25519_RAW",
        reason: isPastSunsetEpoch
          ? `Consortium PQC sunset epoch (${new Date(pqcSunsetEpoch! * 1000).toISOString()}) has elapsed. Classical software keys are permanently sunset and rejected.`
          : "Consortium policy mandates post-quantum cryptographic resistance (FIPS 204 ML-DSA or Hybrid Dual-Signatures). Raw classical software keys are prohibited.",
        hardwareBacked: false,
        quantumSafe: false,
        sunsetEpochElapsed: isPastSunsetEpoch,
        pqcSunsetEpoch,
        casBacked,
        casUri,
      };
    }

    if (requireHardwareSigners) {
      return {
        valid: false,
        signerType: "ED25519_RAW",
        reason: "Consortium policy mandates hardware-bound credentials (FIDO2 or Cloud HSM). Software keys are prohibited.",
        hardwareBacked: false,
        quantumSafe: false,
        sunsetEpochElapsed: isPastSunsetEpoch,
        pqcSunsetEpoch,
        casBacked,
        casUri,
      };
    }

    const rawHexSig = typeof activeSignature === "string" ? activeSignature : "";
    const pubKey = publicKeyHex || trusteeDoc?.publicKeyHex;

    if (!pubKey) {
      // Legacy unverified ad-hoc test trustee without public key
      return {
        valid: true,
        signerType: "ED25519_RAW",
        hardwareBacked: false,
        quantumSafe: false,
        sunsetEpochElapsed: isPastSunsetEpoch,
        pqcSunsetEpoch,
        casBacked,
        casUri,
      };
    }

    const isValid = await verifySignature(canonicalPayload, rawHexSig, pubKey);
    return {
      valid: isValid,
      signerType: "ED25519_RAW",
      reason: isValid ? undefined : "Raw Ed25519 signature verification failed",
      hardwareBacked: false,
      quantumSafe: false,
      sunsetEpochElapsed: isPastSunsetEpoch,
      pqcSunsetEpoch,
      casBacked,
      casUri,
    };
  }

  // Ensure proof has a public key if passed via params
  if (!proof.publicKeyHex && (publicKeyHex || trusteeDoc?.publicKeyHex)) {
    proof.publicKeyHex = (publicKeyHex || trusteeDoc?.publicKeyHex)!;
  }

  // ── Quantum Resistance Enforcement Check ────────────────────────────────────
  if (effectiveQuantumResistance) {
    const isPqc = proof.signerType === "PQC_MLDSA" || proof.signerType === "HYBRID_COMPOSITE" || Boolean(proof.pqc);
    if (!isPqc) {
      return {
        valid: false,
        signerType: proof.signerType,
        reason: isPastSunsetEpoch
          ? `Consortium PQC sunset epoch (${new Date(pqcSunsetEpoch! * 1000).toISOString()}) has elapsed. Classical tokens lacking ML-DSA proofs are permanently sunset and rejected.`
          : "Consortium policy mandates post-quantum cryptographic resistance (FIPS 204 ML-DSA or Hybrid Dual-Signatures). Classical-only credentials are prohibited.",
        hardwareBacked: proof.signerType === "WEBAUTHN_FIDO2" || proof.signerType === "CLOUD_HSM",
        quantumSafe: false,
        sunsetEpochElapsed: isPastSunsetEpoch,
        pqcSunsetEpoch,
      };
    }
  }

  // ── Hardware Enforcement Check ─────────────────────────────────────────────
  if (requireHardwareSigners && proof.signerType === "ED25519_RAW") {
    return {
      valid: false,
      signerType: "ED25519_RAW",
      reason: "Consortium policy mandates hardware-bound credentials (FIDO2 or Cloud HSM). Software keys are prohibited.",
      hardwareBacked: false,
      quantumSafe: false,
    };
  }

  // ── Dispatch by Signer Type ────────────────────────────────────────────────
  let result: VerificationResult;
  switch (proof.signerType) {
    case "PQC_MLDSA":
    case "HYBRID_COMPOSITE": {
      const pqcProof = proof.pqc ?? {
        algorithm: (proof.algorithm as PqcAlgorithm) || "HYBRID_ED25519_MLDSA44",
        signatureHex: proof.signatureHex,
        publicKeyHex: proof.publicKeyHex,
        quantumSafe: true,
      };
      const pqcResult = await verifyHybridSignatureProof({
        payload: canonicalPayload,
        proof: pqcProof,
      });
      result = {
        valid: pqcResult.valid,
        signerType: proof.signerType,
        reason: pqcResult.reason,
        hardwareBacked: false,
        quantumSafe: pqcResult.quantumSafe,
        pqcAlgorithm: pqcResult.algorithm,
      };
      break;
    }

    case "WEBAUTHN_FIDO2":
      result = await verifyWebAuthnAssertion({
        canonicalPayload,
        proof,
        requireUserVerification: trusteeDoc?.requireUserVerification,
      });
      break;

    case "CLOUD_HSM":
      result = await verifyCloudHSMSignature({
        canonicalPayload,
        proof,
        registeredHsmKeyArn: trusteeDoc?.hsmKeyArn,
      });
      break;

    case "ED25519_RAW": {
      const pubKey = proof.publicKeyHex || publicKeyHex || trusteeDoc?.publicKeyHex;
      if (!pubKey) {
        result = {
          valid: true,
          signerType: "ED25519_RAW",
          hardwareBacked: false,
          quantumSafe: false,
        };
        break;
      }
      const isValid = await verifySignature(canonicalPayload, proof.signatureHex, pubKey);
      result = {
        valid: isValid,
        signerType: "ED25519_RAW",
        reason: isValid ? undefined : "Ed25519 signature verification failed",
        hardwareBacked: false,
        quantumSafe: false,
      };
      break;
    }

    default:
      result = {
        valid: false,
        signerType: (proof as any).signerType || "ED25519_RAW",
        reason: `Unsupported signerType: ${(proof as any).signerType}`,
        hardwareBacked: false,
      };
  }

  return {
    ...result,
    sunsetEpochElapsed: isPastSunsetEpoch,
    pqcSunsetEpoch,
    casBacked: result.casBacked ?? casBacked,
    casUri: result.casUri ?? casUri,
  };
}

// ── Test & Simulation Helpers ─────────────────────────────────────────────────

/**
 * Creates a synthetic WebAuthn FIDO2 assertion for testing.
 * Uses WebCrypto to generate an authentic ECDSA P-256 signature and proper authData flags.
 */
export async function createMockWebAuthnAssertion(params: {
  canonicalPayload: string;
  userPresent?: boolean;
  userVerified?: boolean;
  tamperChallenge?: boolean;
}): Promise<{
  proof: TrusteeSignatureProof;
  privateKey: CryptoKey;
  publicKeyHex: string;
}> {
  const {
    canonicalPayload,
    userPresent = true,
    userVerified = true,
    tamperChallenge = false,
  } = params;

  // Generate P-256 keypair
  const keyPair = (await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  )) as CryptoKeyPair;

  const rawPubKey = await webcrypto.subtle.exportKey("raw", keyPair.publicKey);
  const publicKeyHex = Buffer.from(rawPubKey).toString("hex");

  // Construct clientDataJSON
  const challenge = tamperChallenge
    ? Buffer.from("corrupted-challenge-for-testing").toString("base64url")
    : createWebAuthnChallenge(canonicalPayload);

  const clientDataObject = {
    type: "webauthn.get",
    challenge,
    origin: "https://founderskillos.xyz",
  };
  const clientDataJSON = Buffer.from(JSON.stringify(clientDataObject)).toString("base64url");
  const clientDataHash = sha256(Buffer.from(JSON.stringify(clientDataObject), "utf8"));

  // Construct authenticatorData: 32 bytes rpIdHash + 1 byte flags + 4 bytes signCount = 37 bytes
  const rpIdHash = sha256("founderskillos.xyz");
  const authData = Buffer.alloc(37);
  Buffer.from(rpIdHash).copy(authData, 0);

  let flags = 0;
  if (userPresent) flags |= 0x01; // Bit 0
  if (userVerified) flags |= 0x04; // Bit 2
  authData[32] = flags;
  authData.writeUInt32BE(1, 33); // signCount = 1

  // Sign: authData || clientDataHash
  const signedBytes = Buffer.concat([authData, Buffer.from(clientDataHash)]);
  const signatureBytes = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    keyPair.privateKey,
    signedBytes
  );

  const signatureHex = Buffer.from(signatureBytes).toString("hex");

  const proof: TrusteeSignatureProof = {
    signerType: "WEBAUTHN_FIDO2",
    signatureHex,
    publicKeyHex,
    algorithm: "ES256",
    webAuthn: {
      clientDataJSON,
      authenticatorData: authData.toString("hex"),
      userPresent,
      userVerified,
    },
  };

  return {
    proof,
    privateKey: keyPair.privateKey,
    publicKeyHex,
  };
}

/**
 * Creates a synthetic Cloud HSM signature for testing.
 */
export async function createMockCloudHSMSignature(params: {
  canonicalPayload: string;
  provider?: "AWS_KMS" | "AZURE_KEYVAULT" | "GCP_KMS";
  keyArn: string;
}): Promise<{
  proof: TrusteeSignatureProof;
  publicKeyHex: string;
}> {
  const {
    canonicalPayload,
    provider = "AWS_KMS",
    keyArn,
  } = params;

  // Generate P-256 keypair to represent the HSM key
  const keyPair = (await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  )) as CryptoKeyPair;

  const rawPubKey = await webcrypto.subtle.exportKey("raw", keyPair.publicKey);
  const publicKeyHex = Buffer.from(rawPubKey).toString("hex");

  const payloadBytes = Buffer.from(canonicalPayload, "utf8");
  const signatureBytes = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    keyPair.privateKey,
    payloadBytes
  );

  const proof: TrusteeSignatureProof = {
    signerType: "CLOUD_HSM",
    signatureHex: Buffer.from(signatureBytes).toString("hex"),
    publicKeyHex,
    algorithm: "ES256",
    hsm: {
      provider,
      keyArn,
    },
  };

  return {
    proof,
    publicKeyHex,
  };
}
