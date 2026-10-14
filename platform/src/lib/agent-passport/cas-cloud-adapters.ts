/**
 * CAS Cloud Storage Adapters — Phase 11
 *
 * Pluggable Tier-3 remote cloud adapter interface for Content Addressable Storage.
 * Supported drivers: AWS S3, Cloudflare R2 (S3-compatible), MinIO, (extensible).
 *
 * Design:
 *  - Adapters implement a minimal `CasCloudAdapter` interface (put / get / has / list).
 *  - The global registry holds one active adapter per named environment.
 *  - `cas-storage.ts` Tier-2 disk writes are extended to push to the configured
 *    Tier-3 adapter in parallel (non-blocking, best-effort).
 *  - All adapters are read-transparent: getCasBlob() falls through to cloud on
 *    cache/disk misses.
 *
 * 3AM TEST:
 *  `getCasCloudAdapter()` always returns the currently configured driver.
 *  If no driver is configured, the NullAdapter is returned — it silently no-ops
 *  on writes and throws a clear `CasCloudBlobNotFoundError` on reads.
 *
 * SUCCESSOR TEST:
 *  To add a new cloud provider, implement `CasCloudAdapter` and call
 *  `registerCasCloudAdapter("my-driver", new MyDriver(config))`.
 */

import { createHash, createHmac } from "node:crypto";
import { parseCasUri } from "./cas-storage";

// ── Core Interface ─────────────────────────────────────────────────────────────

/**
 * Unified interface for all remote cloud CAS storage backends.
 * Implemented by S3CasAdapter, R2CasAdapter, MinIOCasAdapter, etc.
 */
export interface CasCloudAdapter {
  /** Adapter identifier for log attribution */
  readonly driverName: string;

  /**
   * Stores a blob. The key MUST be the hex digest.
   * Returns the canonical public URL or storage path on success.
   */
  put(digestHex: string, data: Buffer, metadata?: CasCloudPutMeta): Promise<string>;

  /**
   * Retrieves a blob by hex digest.
   * Throws `CasCloudBlobNotFoundError` if the key does not exist.
   */
  get(digestHex: string): Promise<Buffer>;

  /**
   * Returns true if the blob exists in the remote store.
   * MUST NOT throw on "not found" — return false instead.
   */
  has(digestHex: string): Promise<boolean>;

  /**
   * Lists stored blobs, optionally filtered by prefix.
   * Returns an array of hex digest keys (not full URIs).
   */
  list(prefix?: string): Promise<string[]>;
}

export interface CasCloudPutMeta {
  contentType?: string;
  /** Original CAS URI for audit / metadata tagging */
  casUri?: string;
  /** Size in bytes for remote validation */
  byteSize?: number;
}

// ── Error Types ───────────────────────────────────────────────────────────────

export class CasCloudBlobNotFoundError extends Error {
  constructor(digest: string, driver: string) {
    super(`[CAS-CLOUD:${driver}] Blob not found: ${digest}`);
    this.name = "CasCloudBlobNotFoundError";
  }
}

export class CasCloudAdapterError extends Error {
  constructor(driver: string, operation: string, cause: string) {
    super(`[CAS-CLOUD:${driver}] ${operation} failed: ${cause}`);
    this.name = "CasCloudAdapterError";
  }
}

// ── Adapter Registry ──────────────────────────────────────────────────────────

/** Global adapter registry (name → driver instance) */
const _adapterRegistry = new Map<string, CasCloudAdapter>();
let _activeAdapterName: string | null = null;

/**
 * Registers a cloud adapter under a given name.
 * If `setActive` is true (default), this becomes the active Tier-3 adapter.
 */
export function registerCasCloudAdapter(
  name: string,
  adapter: CasCloudAdapter,
  setActive = true
): void {
  _adapterRegistry.set(name, adapter);
  if (setActive) {
    _activeAdapterName = name;
    console.info(`[CAS-CLOUD] Active adapter set: ${adapter.driverName} ("${name}")`);
  }
}

/**
 * Returns the currently active cloud adapter.
 * Falls back to NullAdapter when no adapter is configured.
 */
export function getCasCloudAdapter(): CasCloudAdapter {
  if (_activeAdapterName && _adapterRegistry.has(_activeAdapterName)) {
    return _adapterRegistry.get(_activeAdapterName)!;
  }
  return nullAdapter;
}

/** Returns a named adapter or undefined if not registered. */
export function getNamedCasCloudAdapter(name: string): CasCloudAdapter | undefined {
  return _adapterRegistry.get(name);
}

/** Lists all registered adapter names. */
export function listRegisteredAdapters(): string[] {
  return Array.from(_adapterRegistry.keys());
}

// ── Null Adapter (safe no-op default) ─────────────────────────────────────────

/**
 * Safe no-op adapter returned when no cloud adapter is configured.
 * Writes are silently dropped. Reads throw CasCloudBlobNotFoundError.
 */
const nullAdapter: CasCloudAdapter = {
  driverName: "NullAdapter",
  async put() { return "null://"; },
  async get(digest) {
    throw new CasCloudBlobNotFoundError(digest, "NullAdapter");
  },
  async has() { return false; },
  async list() { return []; },
};

// ── S3-Compatible Adapter (AWS S3 / Cloudflare R2 / MinIO) ───────────────────

export interface S3AdapterConfig {
  bucket: string;
  endpoint?: string;
  region?: string;
  accessKeyId: string;
  secretAccessKey: string;
  keyPrefix?: string;
  /** Force path-style addressing — required for MinIO/R2 */
  forcePathStyle?: boolean;
}

/**
 * S3-Compatible CAS Adapter.
 *
 * Implements AWS Signature Version 4 signing with a lightweight fetch-based
 * transport so this module remains edge-runtime compatible (no Node.js
 * HTTP/S binary modules).
 *
 * Works with: AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze B2.
 *
 * For high-throughput production deployments, replace `_s3Request` internals
 * with @aws-sdk/client-s3 PutObjectCommand / GetObjectCommand.
 */
export class S3CasAdapter implements CasCloudAdapter {
  readonly driverName: string;
  protected readonly cfg: Required<S3AdapterConfig>;

  constructor(config: S3AdapterConfig) {
    this.cfg = {
      endpoint: `https://s3.amazonaws.com`,
      region: "us-east-1",
      keyPrefix: "cas/",
      forcePathStyle: false,
      ...config,
    };
    this.driverName = config.endpoint
      ? `S3Compatible(${new URL(config.endpoint).hostname})`
      : `AWS-S3(${config.bucket})`;
  }

  /** Resolves the S3 object key, partitioned by 2-char digest prefix. */
  protected objectKey(digest: string): string {
    return `${this.cfg.keyPrefix}${digest.slice(0, 2)}/${digest}`;
  }

  /** Constructs the full S3 object URL. */
  protected objectUrl(digest: string): string {
    const key = this.objectKey(digest);
    if (this.cfg.forcePathStyle) {
      return `${this.cfg.endpoint.replace(/\/$/, "")}/${this.cfg.bucket}/${key}`;
    }
    // Virtual-hosted-style (AWS default)
    const u = new URL(this.cfg.endpoint);
    return `${u.protocol}//${this.cfg.bucket}.${u.hostname}/${key}`;
  }

  /** Signs and dispatches an S3 REST request using AWS Signature Version 4. */
  protected async _s3Request(
    method: "PUT" | "GET" | "HEAD" | "DELETE",
    digest: string,
    body?: Buffer
  ): Promise<{ status: number; body: Buffer }> {
    const url = this.objectUrl(digest);
    const now = new Date();
    const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
    const amzDate = now.toISOString().replace(/[:\-]/g, "").slice(0, 15) + "Z";

    const payloadHash = body
      ? createHash("sha256").update(body).digest("hex")
      : "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    const parsedUrl = new URL(url);
    const canonicalHeaders: Record<string, string> = {
      host: parsedUrl.hostname,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };
    if (body) canonicalHeaders["content-type"] = "application/octet-stream";

    const sortedHeaderKeys = Object.keys(canonicalHeaders).sort();
    const signedHeaderNames = sortedHeaderKeys.join(";");
    const canonicalHeaderStr = sortedHeaderKeys
      .map((k) => `${k}:${canonicalHeaders[k]}`)
      .join("\n");

    const canonicalRequest = [
      method,
      parsedUrl.pathname,
      "", // query string
      canonicalHeaderStr + "\n",
      signedHeaderNames,
      payloadHash,
    ].join("\n");

    const credentialScope = `${dateStamp}/${this.cfg.region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      createHash("sha256").update(canonicalRequest).digest("hex"),
    ].join("\n");

    // Derive AWS SigV4 HMAC signing key via the standard 4-step key schedule.
    // Each step: createHmac(algo, previousKey).update(thisStepData).digest()
    // The nesting pattern is: hmacSha256(key, data) → Buffer
    const hmacSha256 = (key: Buffer | string, data: string): Buffer =>
      createHmac("sha256", key).update(data).digest();

    const kDate    = hmacSha256(`AWS4${this.cfg.secretAccessKey}`, dateStamp);
    const kRegion  = hmacSha256(kDate, this.cfg.region);
    const kService = hmacSha256(kRegion, "s3");
    const signingKey = hmacSha256(kService, "aws4_request");

    const signature = createHmac("sha256", signingKey)
      .update(stringToSign)
      .digest("hex");

    const authHeader = `AWS4-HMAC-SHA256 Credential=${this.cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaderNames}, Signature=${signature}`;

    const fetchHeaders: Record<string, string> = {
      ...canonicalHeaders,
      Authorization: authHeader,
    };

    // `new Uint8Array(body)` copies the Buffer into a fresh, plain ArrayBuffer.
    // This avoids the ArrayBufferLike (= ArrayBuffer | SharedArrayBuffer) union —
    // SharedArrayBuffer is not in BodyInit, but ArrayBuffer is.
    const bodyInit: ArrayBuffer | undefined = body
      ? new Uint8Array(body).buffer as ArrayBuffer
      : undefined;

    const response = await fetch(url, {
      method,
      headers: fetchHeaders,
      body: bodyInit,
    });

    const responseBody = Buffer.from(await response.arrayBuffer());
    return { status: response.status, body: responseBody };
  }

  async put(digestHex: string, data: Buffer, meta?: CasCloudPutMeta): Promise<string> {
    const { status } = await this._s3Request("PUT", digestHex, data);
    if (status < 200 || status >= 300) {
      throw new CasCloudAdapterError(this.driverName, "PUT", `HTTP ${status}`);
    }
    return this.objectUrl(digestHex);
  }

  async get(digestHex: string): Promise<Buffer> {
    const { status, body } = await this._s3Request("GET", digestHex);
    if (status === 404) throw new CasCloudBlobNotFoundError(digestHex, this.driverName);
    if (status < 200 || status >= 300) {
      throw new CasCloudAdapterError(this.driverName, "GET", `HTTP ${status}`);
    }

    // Integrity: re-verify after download
    const actualDigest = createHash("sha256").update(body).digest("hex");
    if (actualDigest.toLowerCase() !== digestHex.toLowerCase()) {
      throw new CasCloudAdapterError(
        this.driverName,
        "GET",
        `Integrity check failed: expected ${digestHex}, got ${actualDigest}`
      );
    }
    return body;
  }

  async has(digestHex: string): Promise<boolean> {
    try {
      const { status } = await this._s3Request("HEAD", digestHex);
      return status >= 200 && status < 300;
    } catch {
      return false;
    }
  }

  async list(_prefix?: string): Promise<string[]> {
    // Full ListObjectsV2 XML parsing is out-of-scope for this thin adapter.
    // Use @aws-sdk/client-s3 ListObjectsV2Command for production listing.
    console.warn(`[CAS-CLOUD:${this.driverName}] list() stub — use AWS SDK for production list operations.`);
    return [];
  }
}

// ── Cloudflare R2 Adapter ─────────────────────────────────────────────────────

export interface R2AdapterConfig {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  keyPrefix?: string;
}

/**
 * Cloudflare R2 CAS Adapter.
 * Wraps S3CasAdapter with R2-specific defaults.
 */
export class R2CasAdapter extends S3CasAdapter {
  override readonly driverName = "CloudflareR2";

  constructor(config: R2AdapterConfig) {
    super({
      bucket: config.bucket,
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      region: "auto",
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      keyPrefix: config.keyPrefix ?? "cas/",
      forcePathStyle: true,
    });
  }
}

// ── MinIO Adapter ─────────────────────────────────────────────────────────────

export interface MinIOAdapterConfig {
  endpoint: string; // e.g. "http://localhost:9000"
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  keyPrefix?: string;
}

/**
 * MinIO CAS Adapter.
 * Wraps S3CasAdapter with MinIO path-style defaults.
 */
export class MinIOCasAdapter extends S3CasAdapter {
  override readonly driverName = "MinIO";

  constructor(config: MinIOAdapterConfig) {
    super({
      bucket: config.bucket,
      endpoint: config.endpoint,
      region: config.region ?? "us-east-1",
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      keyPrefix: config.keyPrefix ?? "cas/",
      forcePathStyle: true,
    });
  }
}

// ── Cloud Push / Fetch Helpers ─────────────────────────────────────────────────

/**
 * Pushes a blob to the configured Tier-3 cloud adapter.
 *
 * Design: Non-blocking, idempotent, best-effort.
 *  - CAS guarantee means identical blobs never overwrite; `has()` short-circuits.
 *  - Errors are logged but never propagate — Tier-2 disk storage is the durable layer.
 */
export async function pushToCloudTier(
  digestHex: string,
  data: Buffer,
  meta?: CasCloudPutMeta
): Promise<{ success: boolean; url?: string; error?: string }> {
  const adapter = getCasCloudAdapter();
  if (adapter.driverName === "NullAdapter") {
    return { success: true };
  }

  try {
    const exists = await adapter.has(digestHex);
    if (exists) return { success: true };
    const url = await adapter.put(digestHex, data, meta);
    return { success: true, url };
  } catch (err: any) {
    const msg = err?.message ?? String(err);
    console.error(`[CAS-CLOUD] Push failed for ${digestHex}: ${msg}`);
    return { success: false, error: msg };
  }
}

/**
 * Fetches a blob from Tier-3 cloud by CAS URI or hex digest.
 * Used as last-resort fallback after Tier-1 (memory) and Tier-2 (disk) misses.
 * Returns null if unconfigured or not found — never throws.
 */
export async function fetchFromCloudTier(uriOrDigest: string): Promise<Buffer | null> {
  const adapter = getCasCloudAdapter();
  if (adapter.driverName === "NullAdapter") return null;

  const parsed = parseCasUri(uriOrDigest);
  const digest = parsed ? parsed.digest : uriOrDigest.toLowerCase();

  try {
    return await adapter.get(digest);
  } catch (err: any) {
    if (err instanceof CasCloudBlobNotFoundError) return null;
    console.error(`[CAS-CLOUD] Fetch failed for ${digest}: ${err?.message ?? err}`);
    return null;
  }
}

// ── Test Helpers ──────────────────────────────────────────────────────────────

/** Resets the adapter registry. For testing only. */
export function resetCasCloudAdaptersForTesting(): void {
  _adapterRegistry.clear();
  _activeAdapterName = null;
}

/**
 * In-memory CAS adapter for unit tests.
 * Provides full put/get/has/list semantics backed by a plain Map.
 */
export class InMemoryCasAdapter implements CasCloudAdapter {
  readonly driverName = "InMemory";
  private readonly _store = new Map<string, Buffer>();

  async put(digestHex: string, data: Buffer): Promise<string> {
    this._store.set(digestHex, data);
    return `inmemory://${digestHex}`;
  }

  async get(digestHex: string): Promise<Buffer> {
    const buf = this._store.get(digestHex);
    if (!buf) throw new CasCloudBlobNotFoundError(digestHex, this.driverName);
    return buf;
  }

  async has(digestHex: string): Promise<boolean> {
    return this._store.has(digestHex);
  }

  async list(prefix?: string): Promise<string[]> {
    const keys = Array.from(this._store.keys());
    return prefix ? keys.filter((k) => k.startsWith(prefix)) : keys;
  }

  get size(): number { return this._store.size; }
}
