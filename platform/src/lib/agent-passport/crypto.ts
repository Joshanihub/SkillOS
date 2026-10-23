/**
 * Agent Passport Cryptography
 * 
 * Ed25519 signing and verification for JWT tokens
 * 
 * Why Ed25519:
 * - Fast: ~100k signatures/sec, ~40k verifications/sec
 * - Small: 32-byte private keys, 32-byte public keys, 64-byte signatures
 * - Deterministic: same message always produces same signature (no nonce)
 * - Quantum-resistant considerations: better than RSA against future attacks
 * - Standard: RFC 8032, widely supported in crypto libraries
 * 
 * Security properties:
 * - 128-bit security level (equivalent to 256-bit symmetric key)
 * - Collision-resistant (Ed25519 uses SHA-512 internally)
 * - No known practical attacks as of 2026
 */

import { webcrypto } from 'node:crypto';

/**
 * Ed25519 keypair for signing and verification
 */
export interface Ed25519KeyPair {
  /** Private key (32 bytes) - MUST be kept secret */
  privateKey: Uint8Array;

  /** Public key (32 bytes) - can be shared */
  publicKey: Uint8Array;

  /** Key identifier for rotation tracking */
  keyId: string;

  /** Creation timestamp */
  createdAt: Date;

  /** Expiration timestamp (for rotation) */
  expiresAt?: Date | null;
}

/**
 * JWT header for Ed25519 signatures
 */
interface JWTHeader {
  /** Algorithm identifier */
  alg: 'EdDSA';

  /** Token type */
  typ: 'JWT';

  /** Key ID (for key rotation) */
  kid: string;
}

/**
 * Generate a new Ed25519 keypair
 * 
 * Uses Web Crypto API (available in Node.js 19+)
 * Returns raw key material, not CryptoKey objects (for database storage)
 */
export async function generateKeyPair(keyId: string): Promise<Ed25519KeyPair> {
  const keypair = await webcrypto.subtle.generateKey(
    {
      name: 'Ed25519',
    },
    true, // extractable
    ['sign', 'verify']
  ) as CryptoKeyPair; // Ed25519 always returns a keypair

  // Export as raw bytes for storage
  const privateKeyBytes = await webcrypto.subtle.exportKey('pkcs8', keypair.privateKey);
  const publicKeyBytes = await webcrypto.subtle.exportKey('spki', keypair.publicKey);

  // Extract raw 32-byte keys from DER-encoded formats
  // PKCS#8 private key: last 32 bytes are the actual key
  // SPKI public key: last 32 bytes are the actual key
  const privateKey = new Uint8Array(privateKeyBytes).slice(-32);
  const publicKey = new Uint8Array(publicKeyBytes).slice(-32);

  return {
    privateKey,
    publicKey,
    keyId,
    createdAt: new Date(),
  };
}

/**
 * Import Ed25519 private key from bytes
 */
async function importPrivateKey(privateKeyBytes: Uint8Array): Promise<CryptoKey> {
  // Wrap in PKCS#8 DER format for Web Crypto API
  const pkcs8Header = new Uint8Array([
    0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
    0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
  ]);

  const pkcs8 = new Uint8Array(pkcs8Header.length + privateKeyBytes.length);
  pkcs8.set(pkcs8Header, 0);
  pkcs8.set(privateKeyBytes, pkcs8Header.length);

  return webcrypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    {
      name: 'Ed25519',
    },
    false,
    ['sign']
  );
}

/**
 * Import Ed25519 public key from bytes
 */
async function importPublicKey(publicKeyBytes: Uint8Array): Promise<CryptoKey> {
  // Wrap in SPKI DER format for Web Crypto API
  const spkiHeader = new Uint8Array([
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65,
    0x70, 0x03, 0x21, 0x00,
  ]);

  const spki = new Uint8Array(spkiHeader.length + publicKeyBytes.length);
  spki.set(spkiHeader, 0);
  spki.set(publicKeyBytes, spkiHeader.length);

  return webcrypto.subtle.importKey(
    'spki',
    spki,
    {
      name: 'Ed25519',
    },
    false,
    ['verify']
  );
}

/**
 * Base64URL encoding (RFC 4648 Section 5)
 * 
 * Standard base64 but with URL-safe characters:
 * - Replace + with -
 * - Replace / with _
 * - Remove padding =
 */
function base64urlEncode(data: Uint8Array | string): string {
  const bytes = typeof data === 'string'
    ? new TextEncoder().encode(data)
    : data;

  const base64 = Buffer.from(bytes).toString('base64');

  return base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Base64URL decoding
 */
function base64urlDecode(encoded: string): Uint8Array {
  // Convert back to standard base64
  let base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');

  // Add padding if needed
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }

  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * Sign a JWT with Ed25519 private key
 * 
 * @param payload - JWT claims object
 * @param keypair - Ed25519 keypair with private key
 * @returns Compact JWT string: {header}.{payload}.{signature}
 */
export async function signJWT<T extends Record<string, unknown>>(
  payload: T,
  keypair: Ed25519KeyPair
): Promise<string> {
  const header: JWTHeader = {
    alg: 'EdDSA',
    typ: 'JWT',
    kid: keypair.keyId,
  };

  // Encode header and payload
  const encodedHeader = base64urlEncode(JSON.stringify(header));
  const encodedPayload = base64urlEncode(JSON.stringify(payload));

  // Sign: header.payload
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signingInputBytes = new TextEncoder().encode(signingInput);

  const privateKey = await importPrivateKey(keypair.privateKey);
  const signatureBytes = await webcrypto.subtle.sign(
    'Ed25519',
    privateKey,
    signingInputBytes
  );

  const encodedSignature = base64urlEncode(new Uint8Array(signatureBytes));

  return `${signingInput}.${encodedSignature}`;
}

/**
 * Verify and decode a JWT signed with Ed25519
 * 
 * @param token - Compact JWT string
 * @param publicKey - Ed25519 public key (32 bytes)
 * @returns Decoded payload if valid, null if invalid
 */
export async function verifyJWT<T extends Record<string, unknown>>(
  token: string,
  publicKey: Uint8Array
): Promise<{ header: JWTHeader; payload: T } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;

    // Decode header and payload
    const headerJson = new TextDecoder().decode(base64urlDecode(encodedHeader));
    const payloadJson = new TextDecoder().decode(base64urlDecode(encodedPayload));

    const header = JSON.parse(headerJson) as JWTHeader;
    const payload = JSON.parse(payloadJson) as T;

    // Verify algorithm
    if (header.alg !== 'EdDSA') {
      return null;
    }

    // Verify signature
    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const signingInputBytes = new TextEncoder().encode(signingInput);
    const signatureBytes = base64urlDecode(encodedSignature);

    const cryptoPublicKey = await importPublicKey(publicKey);
    const valid = await webcrypto.subtle.verify(
      'Ed25519',
      cryptoPublicKey,
      signatureBytes,
      signingInputBytes
    );

    if (!valid) {
      return null;
    }

    return { header, payload };
  } catch {
    return null;
  }
}

/**
 * Extract key ID from JWT without verification
 * 
 * Used to look up the correct public key before verification
 */
export function extractKeyId(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }

    const headerJson = new TextDecoder().decode(base64urlDecode(parts[0]));
    const header = JSON.parse(headerJson) as JWTHeader;

    return header.kid || null;
  } catch {
    return null;
  }
}

/**
 * SHA-256 hash for fingerprinting
 * 
 * Used for:
 * - Policy version hashes
 * - Request fingerprints (excluding secrets)
 * - Artifact content hashes
 */
export async function sha256(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string'
    ? new TextEncoder().encode(data)
    : data;

  const hashBuffer = await webcrypto.subtle.digest('SHA-256', bytes);
  const hashArray = new Uint8Array(hashBuffer);

  // Convert to hex string
  return Array.from(hashArray)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generate cryptographically secure random ID
 * 
 * Returns 32 hex characters (128 bits of entropy)
 */
export function generateSecureId(): string {
  const bytes = webcrypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Constant-time string comparison
 * 
 * Prevents timing attacks when comparing secrets or signatures
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return result === 0;
}

/**
 * Retrieves the currently active signing key from the database, or creates one.
 * The private key is currently stored directly in the database; this helper is
 * not HSM/KMS-backed and does not protect the key from database operators.
 */
export async function getOrCreateSigningKey(): Promise<{
  id: string;
  keyId: string;
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}> {
  const { prisma } = await import("@/lib/prisma");

  const existing = await prisma.ed25519KeyPair.findFirst({
    where: {
      purpose: "receipt_signing",
      isActive: true,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    return {
      id: existing.id,
      keyId: existing.keyId,
      privateKey: new Uint8Array(existing.privateKey),
      publicKey: new Uint8Array(existing.publicKey),
    };
  }

  // Create new active receipt signing key
  const keyId = `key_${generateSecureId()}`;
  const keypair = await generateKeyPair(keyId);

  const created = await prisma.ed25519KeyPair.create({
    data: {
      keyId,
      publicKey: Buffer.from(keypair.publicKey),
      privateKey: Buffer.from(keypair.privateKey),
      purpose: "receipt_signing",
      isActive: true,
    },
  });

  return {
    id: created.id,
    keyId: created.keyId,
    privateKey: keypair.privateKey,
    publicKey: keypair.publicKey,
  };
}

/**
 * Signs an arbitrary string payload with an Ed25519 private key.
 * Returns lowercase hex-encoded signature.
 */
export async function signPayload(
  payload: string,
  privateKeyBytes: Uint8Array | string
): Promise<string> {
  const privateKey = typeof privateKeyBytes === "string"
    ? new Uint8Array(Buffer.from(privateKeyBytes, "hex"))
    : privateKeyBytes;

  const cryptoKey = await importPrivateKey(privateKey);
  const dataBytes = new TextEncoder().encode(payload);
  const signatureBytes = await webcrypto.subtle.sign("Ed25519", cryptoKey, dataBytes);
  return Buffer.from(signatureBytes).toString("hex");
}

/**
 * Verifies an Ed25519 signature against an arbitrary string payload.
 */
export async function verifySignature(
  payload: string,
  signatureHex: string,
  publicKeyBytes: Uint8Array | string
): Promise<boolean> {
  try {
    const publicKey = typeof publicKeyBytes === "string"
      ? new Uint8Array(Buffer.from(publicKeyBytes, "hex"))
      : publicKeyBytes;

    const cryptoKey = await importPublicKey(publicKey);
    const dataBytes = new TextEncoder().encode(payload);
    const signatureBytes = new Uint8Array(Buffer.from(signatureHex, "hex"));

    return await webcrypto.subtle.verify("Ed25519", cryptoKey, signatureBytes, dataBytes);
  } catch {
    return false;
  }
}

