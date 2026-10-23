/**
 * platform/src/lib/agent-passport/hardware-signer.ts
 *
 * Trustee Signature Proof Verifier
 * ──────────────────────────────────────────────────────────────────────────────────
 * Verifies trustee signature bytes and selected WebAuthn assertion fields. It does
 * not perform WebAuthn credential-registration attestation or call cloud KMS/HSM
 * providers, so it never reports a proof as hardware-backed:
 *
 *   1. W3C WebAuthn / FIDO2 Hardware Tokens:
 *      - Binds to physical YubiKeys, Apple Touch ID / Secure Enclave, Windows Hello.
 *      - Cryptographic algorithm: ES256 (ECDSA P-256 with SHA-256).
 *      - Verifies User Presence (UP bit 0) and optional User Verification (UV bit 2).
 *      - Hardware backing is not verified by this module.
 *
 *   2. Cloud Hardware Security Modules (Cloud HSM / KMS):
 *      - Binds to AWS CloudHSM / KMS, Azure Key Vault, Google Cloud KMS.
 *      - Cryptographic algorithm: ES256, RS256, or Ed25519.
 *      - Provider key identity and hardware boundary are not independently attested.
 *
 *   3. Legacy Ed25519 Software Keypairs:
 *      - Maintained for backwards compatibility and offline development.
 *      - Can be strictly rejected when a consortium policy sets `requireHardwareSigners = true`.
 *
 * Hardware-required policies fail closed until enrollment and provider attestation
 * are integrated and independently tested.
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
  /** Client data JSON supplied with the asserted signer proof. */
  clientDataJSON: string;
  /** Authenticator data bytes in hex or base64url (contains flags: UP bit 0, UV bit 2) */
  authenticatorData: string;
  /** Caller-declared User Presence flag; verifier reads the signed authenticator data. */
  userPresent?: boolean;
  /** Caller-declared User Verification flag; verifier reads the signed authenticator data. */
  userVerified?: boolean;
}

export interface CloudHSMSignaturePayload {
  /** Claimed Cloud KMS / HSM provider name. */
  provider: "AWS_KMS" | "AZURE_KEYVAULT" | "GCP_KMS" | "PKCS11_HARDWARE";
  /** Claimed key identifier; provider attestation is not verified here. */
  keyArn: string;
  /** Key version if applicable */
  keyVersion?: string;
  /** Optional cryptographic attestation statement */
  attestationStatement?: string;
}

export interface TrusteeSignatureProof {
  /** Claimed signer mechanism. Hardware backing is reported separately. */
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

function expectedWebAuthnRelyingParty(): { origin: string; rpId: string } | null {
  try {
    const origin = new URL(process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz");
    const localHttp = origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if (origin.protocol !== "https:" && !localHttp) return null;
    if (origin.username || origin.password) return null;
    return { origin: origin.origin, rpId: origin.hostname };
  } catch {
    return null;
  }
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
 * Verifies the signed WebAuthn assertion fields supported here. It does not validate
 * credential registration attestation, counter replay, or hardware backing.
 *
 * Checks the configured origin, relying-party hash, challenge, flags, and ECDSA
 * signature. These checks alone do not prove that a physical authenticator created
 * the key or signed the assertion.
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
      hardwareBacked: false,
    };
  }

  const relyingParty = expectedWebAuthnRelyingParty();
  if (!relyingParty) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "WebAuthn relying-party origin is not configured as a trusted HTTPS origin.",
      hardwareBacked: false,
    };
  }
  if (
    !clientData ||
    clientData.type !== "webauthn.get" ||
    typeof clientData.challenge !== "string" ||
    clientData.origin !== relyingParty.origin ||
    clientData.crossOrigin === true
  ) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "WebAuthn client data type, challenge, origin, or cross-origin state is invalid.",
      hardwareBacked: false,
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
      hardwareBacked: false,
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
      hardwareBacked: false,
    };
  }

  if (authDataBuffer.length < 37) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: `authenticatorData is too short (${authDataBuffer.length} bytes, minimum 37 required)`,
      hardwareBacked: false,
    };
  }

  if (!authDataBuffer.subarray(0, 32).equals(Buffer.from(sha256(relyingParty.rpId)))) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "WebAuthn authenticator data does not match the configured relying-party ID.",
      hardwareBacked: false,
    };
  }

  const flags = authDataBuffer[32];
  const userPresent = (flags & 0x01) !== 0; // Bit 0: UP
  const userVerified = (flags & 0x04) !== 0; // Bit 2: UV

  if (!userPresent) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "WebAuthn assertion does not carry the required User Presence (UP) flag.",
      userPresent: false,
      userVerified,
      hardwareBacked: false,
    };
  }

  if (requireUserVerification && !userVerified) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: "Policy requires User Verification (UV), but the assertion flag is not set.",
      userPresent,
      userVerified: false,
      hardwareBacked: false,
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
        hardwareBacked: false,
      };
    }

    return {
      valid: true,
      signerType: "WEBAUTHN_FIDO2",
      userPresent,
      userVerified,
      hardwareBacked: false,
    };
  } catch (err) {
    return {
      valid: false,
      signerType: "WEBAUTHN_FIDO2",
      reason: `Hardware signature verification error: ${err instanceof Error ? err.message : String(err)}`,
      userPresent,
      userVerified,
      hardwareBacked: false,
    };
  }
}

// ── Cloud HSM Verifier ────────────────────────────────────────────────────────

/**
 * Verifies a signature and compares its claimed key identifier to the trustee record.
 * It does not query AWS, Azure, or GCP to attest the signer or hardware boundary.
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
      hardwareBacked: false,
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
        hardwareBacked: false,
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
        hardwareBacked: false,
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
        hardwareBacked: false,
      };
    }

    return {
      valid: false,
      signerType: "CLOUD_HSM",
      reason: `Unsupported HSM algorithm: ${algorithm}`,
      hardwareBacked: false,
    };
  } catch (err) {
    return {
      valid: false,
      signerType: "CLOUD_HSM",
      reason: `Cloud HSM verification error: ${err instanceof Error ? err.message : String(err)}`,
      hardwareBacked: false,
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
        reason: "A hardware-required policy is active, but this verifier has no registered key to validate hardware backing.",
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
      return {
        valid: false,
        signerType: "ED25519_RAW",
        reason: "A registered public key is required to verify a trustee signature.",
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
        // Signer metadata alone does not establish hardware backing.
        hardwareBacked: false,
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
          valid: false,
          signerType: "ED25519_RAW",
          reason: "A registered public key is required to verify a trustee signature.",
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

  if (requireHardwareSigners && result.valid && !result.hardwareBacked) {
    return {
      ...result,
      valid: false,
      reason: "Hardware-required policy cannot be verified because this proof has no validated hardware attestation.",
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
