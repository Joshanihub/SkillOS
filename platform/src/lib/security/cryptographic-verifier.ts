import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { SignatureVerificationResult } from "./types";

/**
 * Normalizes text content for deterministic cryptographic hashing (LF line endings, trimmed trailing whitespace).
 */
export function canonicalizeContent(content: string): string {
  return content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

/**
 * Computes SHA-256 digest of canonicalized skill content.
 */
export function computeContentDigest(content: string): string {
  return createHash("sha256").update(canonicalizeContent(content), "utf8").digest("hex");
}

/**
 * Signs skill content with a trusted secret or key.
 */
export function signSkillContent(content: string, secret: string, signer: string = "SkillOS Labs Inc-registry"): string {
  const digest = computeContentDigest(content);
  const hmac = createHmac("sha256", secret).update(digest).digest("hex");
  return `sig:v1:${signer}:${hmac}`;
}

/**
 * Cryptographically verifies that a skill has not been tampered with and originates from a trusted signer.
 */
export function verifySkillSignature(
  content: string,
  signature: string | undefined,
  secret: string | undefined
): SignatureVerificationResult {
  const digestSha256 = computeContentDigest(content);
  const verifiedAt = new Date().toISOString();

  if (!signature) {
    return {
      status: "unsigned",
      digestSha256,
      verifiedAt,
      error: "No cryptographic signature provided.",
    };
  }

  if (!secret) {
    return {
      status: "invalid",
      digestSha256,
      verifiedAt,
      error: "Verification secret/key not configured.",
    };
  }

  const parts = signature.split(":");
  if (parts.length !== 4 || parts[0] !== "sig" || parts[1] !== "v1") {
    return {
      status: "invalid",
      digestSha256,
      verifiedAt,
      error: "Malformed signature format; expected sig:v1:<signer>:<hmac>.",
    };
  }

  const signer = parts[2];
  const expectedSignature = signSkillContent(content, secret, signer);

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expectedSignature, "utf8");

  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return {
      status: "invalid",
      signer,
      digestSha256,
      verifiedAt,
      error: "Signature mismatch: content has been modified or signature forged.",
    };
  }

  return {
    status: "valid",
    signer,
    digestSha256,
    verifiedAt,
  };
}
