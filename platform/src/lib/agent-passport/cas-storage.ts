/**
 * Content Addressable Storage (CAS) for High-Frequency Consensus & Post-Quantum Governance
 *
 * Implements off-chain storage for large cryptographic artifacts:
 * - Post-Quantum (NIST FIPS 204 ML-DSA) signatures (2.4 KB - 4.6 KB)
 * - Composite Hybrid Dual-Signatures
 * - Hardware TEE Enclave Attestation Statements & PCR Evidence
 *
 * Design:
 * - Replaces bulky hot-ledger signatures with compact 32-byte cryptographic commitments (`cas://sha256:<digest>`).
 * - Immutable, tamper-evident: Blobs are addressed by their exact cryptographic hash.
 * - Multi-tier architecture:
 *   - Tier 1: In-memory LRU / Content cache for sub-millisecond hot lookups
 *   - Tier 2: Persistent local filesystem CAS directory
 *   - Tier 3: S3 / Cloudflare R2 object storage (when configured)
 */

import { createHash, randomBytes } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { pushToCloudTier, fetchFromCloudTier } from "./cas-cloud-adapters";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CasBlobReference {
  /** Canonical CAS URI, e.g. "cas://sha256:3a4b..." */
  uri: string;
  /** Alias for uri */
  casUri: string;
  /** Cryptographic hex digest */
  digestHex: string;
  /** Hash algorithm used */
  hashAlgorithm: "sha256" | "sha3-256";
  /** Raw byte size */
  byteSize: number;
  /** Unix timestamp stored */
  storedAt: number;
  /** Content type if applicable */
  contentType?: string;
}

export interface CasStorageOptions {
  hashAlgorithm?: "sha256" | "sha3-256";
  contentType?: string;
  casStorageDir?: string;
  /**
   * If false, skips Tier-3 cloud push after Tier-2 write.
   * Default: true (push to cloud adapter if one is configured).
   */
  cloudPush?: boolean;
}

// ── In-Memory Cache (Tier 1) ──────────────────────────────────────────────────

const memoryCasCache = new Map<string, Buffer>();
const CAS_DEFAULT_DIR = path.join(process.cwd(), ".cas-storage");

// Ensure directory exists asynchronously on write
let casDirInitialized = false;

async function ensureCasDir(dir: string = CAS_DEFAULT_DIR): Promise<void> {
  if (casDirInitialized) return;
  try {
    await fs.mkdir(dir, { recursive: true });
    casDirInitialized = true;
  } catch {
    // ignore if already exists
  }
}

// ── Digest Computation ────────────────────────────────────────────────────────

/**
 * Computes the cryptographic digest for content-addressable storage.
 */
export function computeCasDigest(
  data: string | Buffer | Uint8Array,
  algorithm: "sha256" | "sha3-256" = "sha256"
): string {
  const hash = createHash(algorithm);
  if (typeof data === "string") {
    hash.update(data, "utf8");
  } else {
    hash.update(Buffer.from(data));
  }
  return hash.digest("hex");
}

/**
 * Computes canonical CAS URI from digest.
 */
export function computeCasUri(digest: string, algorithm: "sha256" | "sha3-256" = "sha256"): string {
  return `cas://${algorithm}:${digest}`;
}

/**
 * Parses a CAS URI (`cas://<algo>:<digest>`) into its algorithm and digest components.
 */
export function parseCasUri(uri: string): { algorithm: "sha256" | "sha3-256"; digest: string } | null {
  if (!uri.startsWith("cas://")) {
    return null;
  }
  const parts = uri.slice(6).split(":");
  if (parts.length === 2 && (parts[0] === "sha256" || parts[0] === "sha3-256")) {
    return { algorithm: parts[0] as "sha256" | "sha3-256", digest: parts[1] };
  }
  // Fallback if no algorithm prefix: cas://<digest> defaults to sha256
  if (parts.length === 1 && /^[a-f0-9]{64}$/i.test(parts[0])) {
    return { algorithm: "sha256", digest: parts[0] };
  }
  return null;
}

/**
 * Checks if a string is a valid CAS URI.
 */
export function isCasUri(value: unknown): value is string {
  return typeof value === "string" && parseCasUri(value) !== null;
}

// ── CRUD Operations ──────────────────────────────────────────────────────────

/**
 * Stores a blob in Content Addressable Storage and returns its cryptographic reference.
 */
export async function putCasBlob(
  data: string | Buffer | Uint8Array,
  options?: CasStorageOptions
): Promise<CasBlobReference> {
  const algorithm = options?.hashAlgorithm ?? "sha256";
  const buffer = Buffer.isBuffer(data)
    ? data
    : typeof data === "string"
    ? Buffer.from(data, "utf8")
    : Buffer.from(data);

  const digestHex = computeCasDigest(buffer, algorithm);
  const uri = `cas://${algorithm}:${digestHex}`;

  // 1. Tier 1: Hot Memory Cache
  memoryCasCache.set(uri, buffer);
  memoryCasCache.set(digestHex, buffer);

  // 2. Tier 2: Persistent Local Storage
  const storageDir = options?.casStorageDir ?? CAS_DEFAULT_DIR;
  try {
    await ensureCasDir(storageDir);
    const filePath = path.join(storageDir, `${digestHex}.blob`);
    await fs.writeFile(filePath, buffer);
  } catch (err) {
    // Non-fatal if filesystem is readonly in serverless edge environment
    console.warn(`[CAS] Warning: failed to persist blob to disk:`, err);
  }

  // 3. Tier 3: Cloud Adapter (non-blocking, best-effort, idempotent)
  // Fire-and-forget: Tier-2 is the durable layer; cloud is warm backup.
  if (options?.cloudPush !== false) {
    void pushToCloudTier(digestHex, buffer, {
      casUri: uri,
      contentType: options?.contentType ?? "application/octet-stream",
      byteSize: buffer.length,
    });
  }

  return {
    uri,
    casUri: uri,
    digestHex,
    hashAlgorithm: algorithm,
    byteSize: buffer.length,
    storedAt: Date.now(),
    contentType: options?.contentType ?? "application/octet-stream",
  };
}

/**
 * Retrieves a blob from Content Addressable Storage and verifies its cryptographic integrity.
 * Throws an error if the blob is missing or if its content does not match the digest.
 */
export async function getCasBlob(
  uriOrDigest: string,
  options?: { casStorageDir?: string }
): Promise<Buffer> {
  const parsed = parseCasUri(uriOrDigest);
  const digest = parsed ? parsed.digest : uriOrDigest.toLowerCase();
  const algorithm = parsed ? parsed.algorithm : "sha256";
  const uri = `cas://${algorithm}:${digest}`;

  // 1. Check Tier 1 Memory Cache
  let buffer = memoryCasCache.get(uri) ?? memoryCasCache.get(digest);

  // 2. Check Tier 2 Filesystem
  if (!buffer) {
    const storageDir = options?.casStorageDir ?? CAS_DEFAULT_DIR;
    const filePath = path.join(storageDir, `${digest}.blob`);
    try {
      buffer = await fs.readFile(filePath);
      // Populate memory cache on Tier-2 hit
      memoryCasCache.set(uri, buffer);
      memoryCasCache.set(digest, buffer);
    } catch {
      // 3. Tier 3: Cloud Adapter fallback on Tier-1 and Tier-2 miss
      const cloudBuffer = await fetchFromCloudTier(uriOrDigest);
      if (cloudBuffer) {
        // Backfill Tier-1 and Tier-2 for future reads
        memoryCasCache.set(uri, cloudBuffer);
        memoryCasCache.set(digest, cloudBuffer);
        try {
          await ensureCasDir(storageDir);
          await fs.writeFile(filePath, cloudBuffer);
        } catch { /* Tier-2 backfill is best-effort */ }
        buffer = cloudBuffer;
      } else {
        throw new Error(`CAS Blob Not Found: "${uriOrDigest}" does not exist in Tier-1 (memory), Tier-2 (disk), or Tier-3 (cloud).`);
      }
    }
  }

  // 3. Cryptographic Verification: Digest MUST match
  const actualDigest = computeCasDigest(buffer, algorithm);
  if (actualDigest.toLowerCase() !== digest.toLowerCase()) {
    throw new Error(
      `CAS Integrity Check Failed: blob content mismatch for "${uriOrDigest}". Expected ${digest}, calculated ${actualDigest}.`
    );
  }

  return buffer;
}

/**
 * Retrieves a text string from Content Addressable Storage.
 */
export async function getCasBlobText(
  uriOrDigest: string,
  options?: { casStorageDir?: string }
): Promise<string> {
  const buffer = await getCasBlob(uriOrDigest, options);
  return buffer.toString("utf8");
}

/**
 * Retrieves and JSON-parses an object from Content Addressable Storage.
 */
export async function getCasBlobJson<T>(
  uriOrDigest: string,
  options?: { casStorageDir?: string }
): Promise<T> {
  const text = await getCasBlobText(uriOrDigest, options);
  return JSON.parse(text) as T;
}

// ── Automatic Offloading & Hydration for Consensus Proofs ─────────────────────

/**
 * Automatically offloads large signature proofs (e.g. NIST ML-DSA / Hybrid Dual-Signatures)
 * to Content Addressable Storage if their serialized byte size exceeds thresholdBytes.
 *
 * Returns a compact commitment URI for hot storage.
 */
export async function offloadLargeSignatureProof(
  proof: any,
  thresholdBytes: number = 512
): Promise<{
  serializedSignature: string;
  casRef?: CasBlobReference;
  isOffloaded: boolean;
  offloaded: boolean;
  casUri?: string;
  casDigest?: string;
  byteSize: number;
}> {
  const rawString = typeof proof === "string" ? proof : JSON.stringify(proof);
  const byteSize = Buffer.byteLength(rawString, "utf8");

  // If payload is already compact (e.g. 64-byte Ed25519 signature), keep inline
  if (byteSize <= thresholdBytes) {
    return {
      serializedSignature: rawString,
      isOffloaded: false,
      offloaded: false,
      byteSize,
    };
  }

  // Offload to CAS
  const casRef = await putCasBlob(rawString, {
    hashAlgorithm: "sha256",
    contentType: "application/json",
  });

  return {
    serializedSignature: casRef.uri,
    casRef,
    isOffloaded: true,
    offloaded: true,
    casUri: casRef.uri,
    casDigest: casRef.digestHex,
    byteSize: casRef.byteSize,
  };
}

/**
 * Transparently hydrates a signature proof.
 * If the signature string is a CAS URI (`cas://...`), retrieves the raw payload from CAS,
 * verifies its cryptographic integrity, and returns the deserialized proof.
 * Otherwise returns the input directly.
 */
export async function hydrateSignatureProof(
  signatureInput: any
): Promise<any> {
  if (typeof signatureInput === "string" && isCasUri(signatureInput)) {
    const jsonStr = await getCasBlobText(signatureInput);
    try {
      return JSON.parse(jsonStr);
    } catch {
      return jsonStr;
    }
  }

  if (typeof signatureInput === "object" && signatureInput !== null && isCasUri(signatureInput.signature)) {
    const jsonStr = await getCasBlobText(signatureInput.signature);
    try {
      return {
        ...signatureInput,
        hydratedProof: JSON.parse(jsonStr),
      };
    } catch {
      return {
        ...signatureInput,
        hydratedProof: jsonStr,
      };
    }
  }

  return signatureInput;
}

// ── Test Helpers ──────────────────────────────────────────────────────────────

/**
 * Clears the memory CAS cache. Used in tests.
 */
export function resetCasStorageForTesting(): void {
  memoryCasCache.clear();
}

export const clearCasMemoryCacheForTesting = resetCasStorageForTesting;
