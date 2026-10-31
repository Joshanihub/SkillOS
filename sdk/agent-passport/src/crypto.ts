/**
 * @skillos/agent-passport — Cryptographic Utilities
 *
 * Implements Ed25519 (EdDSA) signing and verification, SHA-256 digests,
 * and base64url encoding in accordance with RFC 8032 and RFC 7519.
 */

import { createHash, generateKeyPairSync, sign, verify, type KeyObject, createPrivateKey, createPublicKey } from 'node:crypto';

export interface Ed25519KeyPair {
  privateKey: Uint8Array; // 32-byte seed or DER/PKCS8
  publicKey: Uint8Array;  // 32-byte raw public key or SPKI
  keyId: string;
  createdAt: Date;
}

export function base64urlEncode(input: Uint8Array | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  return buf.toString('base64url');
}

export function base64urlDecode(input: string): Uint8Array {
  return new Uint8Array(Buffer.from(input, 'base64url'));
}

export function canonicalJson(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(canonicalJson).join(',') + ']';
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((obj as Record<string, unknown>)[k])}`);
  return '{' + entries.join(',') + '}';
}

export function sha256Hex(data: unknown): string {
  const serialized = typeof data === 'string' ? data : canonicalJson(data);
  return createHash('sha256').update(serialized).digest('hex');
}

/**
 * Generates an Ed25519 keypair for local passport issuance/testing.
 */
export function generateEd25519KeyPair(keyId = `key_${Date.now()}`): Ed25519KeyPair {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
    publicKeyEncoding: { type: 'spki', format: 'der' },
  });

  return {
    privateKey: new Uint8Array(privateKey),
    publicKey: new Uint8Array(publicKey),
    keyId,
    createdAt: new Date(),
  };
}

/**
 * Signs a payload creating a standard JWS token (header.payload.signature)
 */
export function signJwt(payload: Record<string, unknown>, privateKeyDer: Uint8Array | string, keyId: string): string {
  const header = {
    alg: 'EdDSA',
    typ: 'JWT',
    kid: keyId,
  };

  const encodedHeader = base64urlEncode(JSON.stringify(header));
  const encodedPayload = base64urlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key: KeyObject = typeof privateKeyDer === 'string'
    ? createPrivateKey(privateKeyDer)
    : createPrivateKey({ key: Buffer.from(privateKeyDer), format: 'der', type: 'pkcs8' });

  const signature = sign(null, Buffer.from(signingInput), key);
  const encodedSignature = base64urlEncode(new Uint8Array(signature));

  return `${signingInput}.${encodedSignature}`;
}

/**
 * Decodes a JWS without verifying the signature (safe for extracting headers/claims before verification)
 */
export function decodeJwt<T = Record<string, unknown>>(token: string): {
  header: { alg: string; typ: string; kid?: string };
  payload: T;
  signature: Uint8Array;
  signingInput: string;
} {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT: must contain exactly 3 dot-separated segments');
  }

  const headerJson = Buffer.from(parts[0], 'base64url').toString('utf8');
  const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
  const signature = base64urlDecode(parts[2]);

  return {
    header: JSON.parse(headerJson),
    payload: JSON.parse(payloadJson) as T,
    signature,
    signingInput: `${parts[0]}.${parts[1]}`,
  };
}

/**
 * Verifies a JWS token against a public key
 */
export function verifyJwtSignature(token: string, publicKeyDerOrPem: Uint8Array | string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;

    const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`);
    const signature = Buffer.from(parts[2], 'base64url');

    let key: KeyObject;
    if (typeof publicKeyDerOrPem === 'string') {
      key = createPublicKey(publicKeyDerOrPem);
    } else {
      key = createPublicKey({ key: Buffer.from(publicKeyDerOrPem), format: 'der', type: 'spki' });
    }

    return verify(null, signingInput, key, signature);
  } catch {
    return false;
  }
}

/**
 * Signs an arbitrary string with an Ed25519 private key, returning hex signature
 */
export function signRaw(message: string, privateKeyDer: Uint8Array | string): string {
  const key: KeyObject = typeof privateKeyDer === 'string'
    ? createPrivateKey(privateKeyDer)
    : createPrivateKey({ key: Buffer.from(privateKeyDer), format: 'der', type: 'pkcs8' });

  const signature = sign(null, Buffer.from(message, 'utf8'), key);
  return signature.toString('hex');
}

/**
 * Verifies an arbitrary string signature with an Ed25519 public key
 */
export function verifyRaw(message: string, signatureHex: string, publicKeyDerOrPem: Uint8Array | string): boolean {
  try {
    let key: KeyObject;
    if (typeof publicKeyDerOrPem === 'string') {
      if (publicKeyDerOrPem.startsWith('-----BEGIN')) {
        key = createPublicKey(publicKeyDerOrPem);
      } else {
        key = createPublicKey({ key: Buffer.from(publicKeyDerOrPem, 'hex'), format: 'der', type: 'spki' });
      }
    } else {
      key = createPublicKey({ key: Buffer.from(publicKeyDerOrPem), format: 'der', type: 'spki' });
    }

    const signature = Buffer.from(signatureHex, 'hex');
    return verify(null, Buffer.from(message, 'utf8'), key, signature);
  } catch {
    return false;
  }
}
