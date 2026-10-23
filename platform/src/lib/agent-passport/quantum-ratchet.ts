/**
 * Experimental cross-consortium ML-KEM key exchange and symmetric hash-chain demo.
 *
 * Native ML-KEM is implemented by Node/OpenSSL. Node currently marks its KEM
 * APIs as Release Candidate. This module has no application call sites and is
 * not a reviewed production key-management or forward-secrecy protocol.
 * Public/private keys are serialized as DER (SPKI/PKCS#8), not raw FIPS key bytes.
 */

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPair as nodeGenerateKeyPair,
  randomBytes,
  timingSafeEqual,
  type KeyObject,
} from "node:crypto";
import * as nodeCrypto from "node:crypto";
import { signMLDSA, verifyMLDSA, generateMLDSAKeyPair } from "./pqc-signatures";
import { signPayload, verifySignature, generateKeyPair } from "./crypto";
import { getDistributedStateAdapter, type DistributedStateAdapter } from "./distributed-state-adapter";

// ── ML-KEM-768 Parameters (NIST FIPS 203) ──────────────────────────────────
export interface MLKEMParams {
  name: "ML-KEM-768";
  k: number; // 3
  eta1: number; // 2
  eta2: number; // 2
  du: number; // 10
  dv: number; // 4
  pkBytes: number; // 1184 bytes
  skBytes: number; // 2400 bytes
  ctBytes: number; // 1088 bytes
  ssBytes: number; // 32 bytes
}

export const MLKEM_768_PARAMS: MLKEMParams = {
  name: "ML-KEM-768",
  k: 3,
  eta1: 2,
  eta2: 2,
  du: 10,
  dv: 4,
  pkBytes: 1184,
  skBytes: 2400,
  ctBytes: 1088,
  ssBytes: 32,
};

export interface MLKEMKeyPair {
  algorithm: "ML-KEM-768";
  publicKeyHex: string;
  privateKeyHex: string;
  keyFingerprint: string;
  createdAt: number;
}

export interface EncapsulationResult {
  ciphertextHex: string;
  sharedSecretHex: string;
  keyFingerprint: string;
}

export interface RatchetState {
  sessionId: string;
  localConsortiumId: string;
  remoteConsortiumId: string;
  rootKeyHex: string;
  chainKeyHex: string;
  epoch: number;
  lastMessageAt: number;
  ratchetCount: number;
}

export interface RatchetEncryptedMessage {
  sessionId: string;
  epoch: number;
  nonceHex: string;
  ciphertextHex: string;
  macHex: string;
  senderFingerprint: string;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex: string;
    pqcPublicKeyHex: string;
  };
  timestamp: number;
}

const SHA3_256_BYTES = 32;
const AES_256_KEY_BYTES = 32;
const AES_GCM_NONCE_BYTES = 12;
const AES_GCM_TAG_BYTES = 16;
const MAX_HKDF_OUTPUT_BYTES = 255 * SHA3_256_BYTES;

function decodeHex(value: string, label: string, expectedBytes?: number): Buffer {
  if (typeof value !== "string" || value.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(value)) {
    throw new Error(`${label} must be an even-length hexadecimal string`);
  }
  const decoded = Buffer.from(value, "hex");
  if (expectedBytes !== undefined && decoded.length !== expectedBytes) {
    throw new Error(`${label} must be ${expectedBytes} bytes`);
  }
  return decoded;
}

function exportDer(key: KeyObject, type: "spki" | "pkcs8"): Buffer {
  return key.export({ type, format: "der" }) as Buffer;
}

type NodeKeyGeneration = (
  type: string,
  options: Record<string, never>,
  callback: (error: Error | null, publicKey: KeyObject, privateKey: KeyObject) => void,
) => void;
type NodeEncapsulation = (
  publicKey: KeyObject,
  callback: (error: Error | null, result: { sharedKey: Buffer; ciphertext: Buffer }) => void,
) => void;
type NodeDecapsulation = (
  privateKey: KeyObject,
  ciphertext: Buffer,
  callback: (error: Error | null, sharedKey: Buffer) => void,
) => void;

const generateNativeKeyPair = nodeGenerateKeyPair as unknown as NodeKeyGeneration;
const nativeKemCrypto = nodeCrypto as unknown as {
  encapsulate: NodeEncapsulation;
  decapsulate: NodeDecapsulation;
};
const encapsulateNativeKey = nativeKemCrypto.encapsulate;
const decapsulateNativeKey = nativeKemCrypto.decapsulate;

function requireMlKemKey(key: KeyObject, expectedType: "public" | "private"): void {
  if (key.type !== expectedType || String(key.asymmetricKeyType) !== "ml-kem-768") {
    throw new Error(`Expected an ML-KEM-768 ${expectedType} key`);
  }
}

// ── HKDF-SHA3-256 Helper ───────────────────────────────────────────────────
export function hkdfSha3(ikm: Buffer, salt: Buffer, info: string, length: number): Buffer {
  if (!Number.isInteger(length) || length < 1 || length > MAX_HKDF_OUTPUT_BYTES) {
    throw new Error(`HKDF output length must be between 1 and ${MAX_HKDF_OUTPUT_BYTES} bytes`);
  }
  const prk = createHmac("sha3-256", salt).update(ikm).digest();
  let t = Buffer.alloc(0);
  let okm = Buffer.alloc(0);
  let counter = 1;

  while (okm.length < length) {
    const hmac = createHmac("sha3-256", prk);
    if (t.length > 0) hmac.update(t);
    hmac.update(Buffer.from(info, "utf8"));
    hmac.update(Buffer.from([counter]));
    t = hmac.digest();
    okm = Buffer.concat([okm, t]);
    counter++;
  }

  return Buffer.from(okm.subarray(0, length));
}

// ── ML-KEM-768 Key Generation & KEM Operations ─────────────────────────────

/**
 * Generates a native ML-KEM-768 keypair.
 * Requires a Node/OpenSSL build with native ML-KEM support.
 */
export async function generateMLKEMKeyPair(): Promise<MLKEMKeyPair> {
  return new Promise((resolve, reject) => {
    generateNativeKeyPair("ml-kem-768", {}, (error, publicKey, privateKey) => {
      if (error) {
        reject(new Error("Native ML-KEM-768 key generation is unavailable in this Node/OpenSSL build", { cause: error }));
        return;
      }
      try {
        requireMlKemKey(publicKey, "public");
        requireMlKemKey(privateKey, "private");
        const publicKeyDer = exportDer(publicKey, "spki");
        const privateKeyDer = exportDer(privateKey, "pkcs8");
        resolve({
          algorithm: "ML-KEM-768",
          publicKeyHex: publicKeyDer.toString("hex"),
          privateKeyHex: privateKeyDer.toString("hex"),
          keyFingerprint: createHash("sha256").update(publicKeyDer).digest("hex").slice(0, 32),
          createdAt: Date.now(),
        });
      } catch (cause) {
        reject(cause);
      }
    });
  });
}

/**
 * Encapsulates a shared 256-bit secret against peer's ML-KEM-768 public key.
 */
export async function encapsulateSecret(peerPublicKeyHex: string): Promise<EncapsulationResult> {
  const publicKeyDer = decodeHex(peerPublicKeyHex, "ML-KEM-768 public key");
  const publicKey = createPublicKey({ key: publicKeyDer, format: "der", type: "spki" });
  requireMlKemKey(publicKey, "public");
  return new Promise((resolve, reject) => {
    encapsulateNativeKey(publicKey, (error, result) => {
      if (error) {
        reject(new Error("Native ML-KEM-768 encapsulation failed", { cause: error }));
        return;
      }
      resolve({
        ciphertextHex: result.ciphertext.toString("hex"),
        sharedSecretHex: result.sharedKey.toString("hex"),
        keyFingerprint: createHash("sha256").update(publicKeyDer).digest("hex").slice(0, 32),
      });
    });
  });
}

/**
 * Decapsulates the shared 256-bit secret from ciphertext using private key.
 */
export async function decapsulateSecret(
  ciphertextHex: string,
  privateKeyHex: string,
  peerPublicKeyHex: string
): Promise<string> {
  const ciphertext = decodeHex(ciphertextHex, "ML-KEM-768 ciphertext", MLKEM_768_PARAMS.ctBytes);
  const privateKeyDer = decodeHex(privateKeyHex, "ML-KEM-768 private key");
  const expectedPublicKeyDer = decodeHex(peerPublicKeyHex, "ML-KEM-768 public key");
  const privateKey = createPrivateKey({ key: privateKeyDer, format: "der", type: "pkcs8" });
  requireMlKemKey(privateKey, "private");
  const derivedPublicKeyDer = exportDer(createPublicKey(privateKey), "spki");
  if (derivedPublicKeyDer.length !== expectedPublicKeyDer.length ||
      !timingSafeEqual(derivedPublicKeyDer, expectedPublicKeyDer)) {
    throw new Error("ML-KEM-768 public and private keys do not form a pair");
  }
  return new Promise((resolve, reject) => {
    decapsulateNativeKey(privateKey, ciphertext, (error, sharedKey) => {
      if (error) {
        reject(new Error("Native ML-KEM-768 decapsulation failed", { cause: error }));
        return;
      }
      resolve(sharedKey.toString("hex"));
    });
  });
}

// ── Post-Quantum Forward-Secret Dynamic Ratchet ────────────────────────────

/**
 * Initializes a new forward-secret ratchet session between two consortium bridge endpoints.
 */
export function initializeRatchetSession(params: {
  sessionId: string;
  localConsortiumId: string;
  remoteConsortiumId: string;
  sharedSecretHex: string;
}): RatchetState {
  const ikm = decodeHex(params.sharedSecretHex, "ML-KEM shared secret", AES_256_KEY_BYTES);
  if (!params.sessionId || !params.localConsortiumId || !params.remoteConsortiumId) {
    throw new Error("Ratchet session and consortium identifiers are required");
  }
  const salt = Buffer.from(`skillos-ratchet-v1-${params.sessionId}`, "utf8");

  const rootKey = hkdfSha3(ikm, salt, "root-chain", 32);
  const chainKey = hkdfSha3(rootKey, salt, "chain-init", 32);

  return {
    sessionId: params.sessionId,
    localConsortiumId: params.localConsortiumId,
    remoteConsortiumId: params.remoteConsortiumId,
    rootKeyHex: rootKey.toString("hex"),
    chainKeyHex: chainKey.toString("hex"),
    epoch: 0,
    lastMessageAt: Date.now(),
    ratchetCount: 0,
  };
}

/**
 * Advances the ratchet state by one epoch, deriving a message key and new chain key.
 */
export function ratchetAdvance(state: RatchetState): {
  nextState: RatchetState;
  messageKeyHex: string;
} {
  if (!Number.isInteger(state.epoch) || state.epoch < 0) {
    throw new Error("Ratchet epoch must be a non-negative integer");
  }
  const chainKey = decodeHex(state.chainKeyHex, "Ratchet chain key", AES_256_KEY_BYTES);
  const rootKey = decodeHex(state.rootKeyHex, "Ratchet root key", AES_256_KEY_BYTES);

  // A one-way chain separates past message keys; it does not provide forward secrecy.
  const messageKey = createHmac("sha3-256", chainKey)
    .update(Buffer.from(`message-key-epoch-${state.epoch}`, "utf8"))
    .digest();

  // Advance chain key
  const nextChainKey = createHmac("sha3-256", chainKey)
    .update(Buffer.from("next-chain-key", "utf8"))
    .digest();

  const nextState: RatchetState = {
    ...state,
    chainKeyHex: nextChainKey.toString("hex"),
    rootKeyHex: rootKey.toString("hex"),
    epoch: state.epoch + 1,
    lastMessageAt: Date.now(),
    ratchetCount: state.ratchetCount + 1,
  };

  return {
    nextState,
    messageKeyHex: messageKey.toString("hex"),
  };
}

function signedBundle(message: Pick<RatchetEncryptedMessage, "sessionId" | "epoch" | "nonceHex" | "ciphertextHex" | "macHex" | "senderFingerprint" | "timestamp">): string {
  return JSON.stringify([message.sessionId, message.epoch, message.nonceHex, message.ciphertextHex, message.macHex,
    message.senderFingerprint, message.timestamp]);
}

function buildAad(sessionId: string, epoch: number): Buffer {
  return Buffer.from(`skillos-ratchet-v2:${sessionId}:${epoch}`, "utf8");
}

/**
 * Encrypts and authenticates a cross-consortium message with the current ratchet epoch key
 * and signs with classical Ed25519 + PQC ML-DSA-65 notaries.
 */
export async function encryptRatchetMessage(params: {
  state: RatchetState;
  payload: string;
  classicalSigner: { privateKey: Uint8Array; publicKeyHex: string };
  pqcSigner: { privateKeyHex: string; publicKeyHex: string };
}): Promise<{
  encryptedMessage: RatchetEncryptedMessage;
  nextState: RatchetState;
}> {
  const { nextState, messageKeyHex } = ratchetAdvance(params.state);
  const messageKey = Buffer.from(messageKeyHex, "hex");

  const nonce = randomBytes(AES_GCM_NONCE_BYTES);
  const payloadBytes = Buffer.from(params.payload, "utf8");
  const cipher = createCipheriv("aes-256-gcm", messageKey, nonce, { authTagLength: AES_GCM_TAG_BYTES });
  cipher.setAAD(buildAad(params.state.sessionId, params.state.epoch));
  const ciphertext = Buffer.concat([cipher.update(payloadBytes), cipher.final()]);
  const mac = cipher.getAuthTag().toString("hex");
  const timestamp = Date.now();
  const senderFingerprint = createHash("sha256")
    .update(params.classicalSigner.publicKeyHex)
    .digest("hex")
    .slice(0, 32);
  const signedMessage = {
    sessionId: params.state.sessionId,
    epoch: params.state.epoch,
    nonceHex: nonce.toString("hex"),
    ciphertextHex: ciphertext.toString("hex"),
    macHex: mac,
    senderFingerprint,
    timestamp,
  };
  const bundleToSign = signedBundle(signedMessage);

  // Classical Ed25519 signature
  const classicalSig = await signPayload(bundleToSign, params.classicalSigner.privateKey);

  // Quantum-resistant ML-DSA-65 signature
  const pqcSig = await signMLDSA(bundleToSign, params.pqcSigner.privateKeyHex, "ML-DSA-65");

  const encryptedMessage: RatchetEncryptedMessage = {
    sessionId: params.state.sessionId,
    epoch: params.state.epoch,
    nonceHex: nonce.toString("hex"),
    ciphertextHex: ciphertext.toString("hex"),
    macHex: mac,
    senderFingerprint,
    notaryAttestation: {
      classicalSignatureHex: classicalSig,
      classicalPublicKeyHex: params.classicalSigner.publicKeyHex,
      pqcSignatureHex: pqcSig,
      pqcPublicKeyHex: params.pqcSigner.publicKeyHex,
    },
    timestamp,
  };

  return { encryptedMessage, nextState };
}

/**
 * Decrypts and verifies a ratchet-encrypted message.
 */
export async function decryptRatchetMessage(params: {
  state: RatchetState;
  encryptedMessage: RatchetEncryptedMessage;
  trustedNotary: { classicalPublicKeyHex: string; pqcPublicKeyHex: string };
}): Promise<{
  plaintext: string;
  nextState: RatchetState;
  attestationValid: boolean;
}> {
  const { encryptedMessage, state } = params;

  if (encryptedMessage.sessionId !== state.sessionId) {
    throw new Error(`Session ID mismatch: expected ${state.sessionId}, got ${encryptedMessage.sessionId}`);
  }
  if (encryptedMessage.epoch !== state.epoch) {
    throw new Error("Ratchet message epoch does not match the receiver's next expected epoch");
  }

  const trustedClassicalKey = decodeHex(params.trustedNotary.classicalPublicKeyHex, "Trusted classical notary public key");
  const messageClassicalKey = decodeHex(encryptedMessage.notaryAttestation.classicalPublicKeyHex, "Message classical notary public key");
  const trustedPqcKey = decodeHex(params.trustedNotary.pqcPublicKeyHex, "Trusted PQC notary public key");
  const messagePqcKey = decodeHex(encryptedMessage.notaryAttestation.pqcPublicKeyHex, "Message PQC notary public key");
  const trustedKeysMatch = trustedClassicalKey.length === messageClassicalKey.length &&
    timingSafeEqual(trustedClassicalKey, messageClassicalKey) &&
    trustedPqcKey.length === messagePqcKey.length &&
    timingSafeEqual(trustedPqcKey, messagePqcKey);
  if (!trustedKeysMatch) {
    return { plaintext: "", nextState: state, attestationValid: false };
  }

  // 1. Verify both signatures against caller-pinned notary keys.
  const bundleToVerify = signedBundle(encryptedMessage);

  const classicalValid = await verifySignature(
    bundleToVerify,
    encryptedMessage.notaryAttestation.classicalSignatureHex,
    encryptedMessage.notaryAttestation.classicalPublicKeyHex
  );

  const pqcValid = await verifyMLDSA(
    bundleToVerify,
    encryptedMessage.notaryAttestation.pqcSignatureHex,
    encryptedMessage.notaryAttestation.pqcPublicKeyHex,
    "ML-DSA-65"
  );

  if (!classicalValid || !pqcValid) {
    return {
      plaintext: "",
      nextState: state,
      attestationValid: false,
    };
  }

  // 2. Advance ratchet to derive the matching message key
  const { nextState, messageKeyHex } = ratchetAdvance(state);
  const messageKey = Buffer.from(messageKeyHex, "hex");
  const nonce = decodeHex(encryptedMessage.nonceHex, "Ratchet message nonce", AES_GCM_NONCE_BYTES);
  const ciphertext = decodeHex(encryptedMessage.ciphertextHex, "Ratchet ciphertext");
  const authTag = decodeHex(encryptedMessage.macHex, "Ratchet authentication tag", AES_GCM_TAG_BYTES);

  // 3. AES-GCM validates integrity before plaintext is returned.
  let plaintextBytes: Buffer;
  try {
    const decipher = createDecipheriv("aes-256-gcm", messageKey, nonce, { authTagLength: AES_GCM_TAG_BYTES });
    decipher.setAAD(buildAad(encryptedMessage.sessionId, encryptedMessage.epoch));
    decipher.setAuthTag(authTag);
    plaintextBytes = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Ratchet message authentication failed; message was rejected");
  }

  return {
    plaintext: plaintextBytes.toString("utf8"),
    nextState,
    attestationValid: true,
  };
}

/**
 * Advances ratchet state under a lease and monotonic epoch CAS supplied by the
 * selected adapter. Cross-process guarantees depend on that adapter; the
 * process default is unavailable and the in-memory adapter is process-local.
 */
export async function advanceRatchetStateWithLease(
  state: RatchetState,
  adapter: DistributedStateAdapter = getDistributedStateAdapter()
): Promise<{ nextState: RatchetState; messageKeyHex: string }> {
  const lease = await adapter.acquireLease(`ratchet:${state.sessionId}`, 3000);
  if (!lease) {
    throw new Error(`[QuantumRatchet] Failed to acquire a state-adapter lease for session ${state.sessionId}`);
  }
  try {
    const { nextState, messageKeyHex } = ratchetAdvance(state);
    const casRes = await adapter.advanceMonotonicEpoch(
      state.sessionId,
      state.epoch,
      JSON.stringify(nextState)
    );
    if (!casRes.success) {
      throw new Error(`[QuantumRatchet] State-adapter epoch advance failed: ${casRes.reason}`);
    }
    return { nextState, messageKeyHex };
  } finally {
    await lease.release();
  }
}

