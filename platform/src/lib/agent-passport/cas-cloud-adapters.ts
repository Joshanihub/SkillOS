/**
 * CAS Cloud Storage Adapters — Phase 11
 *
 * Pluggable Tier-3 remote cloud adapter interface for Content Addressable Storage.
 * Supported drivers: AWS S3, Cloudflare R2 (S3-compatible), MinIO, (extensible).
 *
 * Design:
 *  - Adapters implement a minimal `CasCloudAdapter` interface (put / get / has / list).
 *  - The global registry holds one active adapter per named environment.
 *  - Local disk is useful for development; production writes require a confirmed
 *    durable cloud copy.
 *  - All adapters are read-transparent: getCasBlob() falls through to cloud on
 *    cache/disk misses.
 *
 * 3AM TEST:
 *  `getCasCloudAdapter()` always returns the currently configured driver.
 *  If no driver is configured, the NullAdapter reports cloud storage as
 *  unavailable; callers must not treat that as a successful durable write.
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

  /** Performs a bounded, non-mutating remote connectivity check. */
  checkHealth(): Promise<void>;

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
  constructor(readonly driver: string, readonly operation: string, cause: string) {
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
 * Fail-closed adapter returned when no cloud adapter is configured.
 * Every operation reports that cloud storage is unavailable.
 */
const nullAdapter: CasCloudAdapter = {
  driverName: "NullAdapter",
  async checkHealth() { throw new CasCloudAdapterError("NullAdapter", "HEALTH", "No cloud CAS adapter is configured."); },
  async put() { throw new CasCloudAdapterError("NullAdapter", "PUT", "No cloud CAS adapter is configured."); },
  async get(digest) {
    throw new CasCloudBlobNotFoundError(digest, "NullAdapter");
  },
  async has() { throw new CasCloudAdapterError("NullAdapter", "HEAD", "No cloud CAS adapter is configured."); },
  async list() { throw new CasCloudAdapterError("NullAdapter", "LIST", "No cloud CAS adapter is configured."); },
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
  /** Injectable transport for deterministic tests and explicitly configured proxies. */
  fetchImplementation?: typeof fetch;
}

const S3_REQUEST_TIMEOUT_MS = 10_000;
const S3_MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
const S3_MAX_LIST_XML_BYTES = 2 * 1024 * 1024;
const S3_LIST_PAGE_SIZE = 1_000;
const S3_MAX_LIST_PAGES = 10;

interface S3ListPage {
  keys: string[];
  isTruncated: boolean;
  nextContinuationToken?: string;
}

function decodeXmlText(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, token: string) => {
    const namedEntities: Record<string, string> = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
    };
    if (token.startsWith("#x")) return String.fromCodePoint(Number.parseInt(token.slice(2), 16));
    if (token.startsWith("#")) return String.fromCodePoint(Number.parseInt(token.slice(1), 10));
    const decoded = namedEntities[token.toLowerCase()];
    if (!decoded) throw new Error("Unknown XML entity in S3 list response.");
    return decoded;
  });
}

function parseS3ListPage(body: Buffer): S3ListPage {
  if (body.byteLength > S3_MAX_LIST_XML_BYTES) {
    throw new Error("S3 list response exceeded its configured size limit.");
  }
  const xml = body.toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("S3 list response contains a forbidden XML declaration.");

  const truncatedMatch = xml.match(/<IsTruncated>\s*(true|false)\s*<\/IsTruncated>/i);
  if (!truncatedMatch) throw new Error("S3 list response is missing IsTruncated.");

  const keys: string[] = [];
  for (const match of xml.matchAll(/<Key>([\s\S]*?)<\/Key>/gi)) {
    keys.push(decodeXmlText(match[1] ?? ""));
  }
  const tokenMatch = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/i);

  return {
    keys,
    isTruncated: truncatedMatch[1]?.toLowerCase() === "true",
    ...(tokenMatch ? { nextContinuationToken: decodeXmlText(tokenMatch[1].trim()) } : {}),
  };
}

function canonicalizeS3Query(query: Readonly<Record<string, string>>): string {
  const encode = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return Object.entries(query)
    .map(([key, value]) => [encode(key), encode(value)] as const)
    .sort(([keyA, valueA], [keyB, valueB]) => keyA.localeCompare(keyB) || valueA.localeCompare(valueB))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

async function readResponseBody(response: Response, maximumBytes: number): Promise<Buffer> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    await response.body?.cancel();
    throw new Error("S3 response exceeded its configured size limit.");
  }

  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        throw new Error("S3 response exceeded its configured size limit.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes);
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
  protected readonly cfg: Required<Omit<S3AdapterConfig, "fetchImplementation">>;
  private readonly fetchImplementation: typeof fetch;

  constructor(config: S3AdapterConfig) {
    const { fetchImplementation = fetch, ...adapterConfig } = config;
    this.fetchImplementation = fetchImplementation;
    this.cfg = {
      endpoint: `https://s3.amazonaws.com`,
      region: "us-east-1",
      keyPrefix: "cas/",
      forcePathStyle: false,
      ...adapterConfig,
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
    return `${u.protocol}//${this.cfg.bucket}.${u.host}/${key}`;
  }

  /** Constructs the bucket URL used by ListObjectsV2. */
  protected bucketUrl(): string {
    const endpoint = this.cfg.endpoint.replace(/\/$/, "");
    if (this.cfg.forcePathStyle) return `${endpoint}/${this.cfg.bucket}`;
    const url = new URL(endpoint);
    return `${url.protocol}//${this.cfg.bucket}.${url.host}`;
  }

  /** Signs and dispatches an S3 REST request using AWS Signature Version 4. */
  protected async _s3Request(
    method: "PUT" | "GET" | "HEAD" | "DELETE",
    digest: string,
    body?: Buffer
  ): Promise<{ status: number; body: Buffer }> {
    return this._signedS3Request(method, this.objectUrl(digest), body);
  }

  protected async _s3ListRequest(query: Readonly<Record<string, string>>): Promise<{ status: number; body: Buffer }> {
    const url = new URL(this.bucketUrl());
    url.search = canonicalizeS3Query(query);
    return this._signedS3Request("GET", url.toString());
  }

  private async _signedS3Request(
    method: "PUT" | "GET" | "HEAD" | "DELETE",
    requestUrl: string,
    body?: Buffer,
  ): Promise<{ status: number; body: Buffer }> {
    if (body && body.byteLength > S3_MAX_RESPONSE_BYTES) {
      throw new CasCloudAdapterError(this.driverName, method, "Request body exceeded the configured size limit.");
    }
    const now = new Date();
    const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
    const amzDate = now.toISOString().replace(/[:\-]/g, "").slice(0, 15) + "Z";

    const payloadHash = body
      ? createHash("sha256").update(body).digest("hex")
      : "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    const parsedUrl = new URL(requestUrl);
    const canonicalHeaders: Record<string, string> = {
      host: parsedUrl.host,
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
      parsedUrl.search.slice(1),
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

    const response = await this.fetchImplementation(parsedUrl, {
      method,
      headers: fetchHeaders,
      body: bodyInit,
      signal: AbortSignal.timeout(S3_REQUEST_TIMEOUT_MS),
    });

    const responseBody = await readResponseBody(response, S3_MAX_RESPONSE_BYTES);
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
    const { status } = await this._s3Request("HEAD", digestHex);
    if (status >= 200 && status < 300) return true;
    if (status === 404) return false;
    throw new CasCloudAdapterError(this.driverName, "HEAD", `HTTP ${status}`);
  }

  async list(prefix = ""): Promise<string[]> {
    if (prefix && !/^[a-f\d]{1,64}$/i.test(prefix)) {
      throw new CasCloudAdapterError(this.driverName, "LIST", "Digest prefix must contain 1 to 64 hexadecimal characters.");
    }

    const digestPrefix = prefix.toLowerCase();
    const objectPrefix = digestPrefix.length >= 2
      ? `${this.cfg.keyPrefix}${digestPrefix.slice(0, 2)}/${digestPrefix}`
      : this.cfg.keyPrefix;
    const digests = new Set<string>();
    let continuationToken: string | undefined;

    for (let pageNumber = 0; pageNumber < S3_MAX_LIST_PAGES; pageNumber += 1) {
      const query: Record<string, string> = {
        "list-type": "2",
        "encoding-type": "url",
        "max-keys": String(S3_LIST_PAGE_SIZE),
        prefix: objectPrefix,
      };
      if (continuationToken) query["continuation-token"] = continuationToken;

      let response: { status: number; body: Buffer };
      try {
        response = await this._s3ListRequest(query);
      } catch (error) {
        throw new CasCloudAdapterError(this.driverName, "LIST", error instanceof Error ? error.message : "Request failed.");
      }
      if (response.status < 200 || response.status >= 300) {
        throw new CasCloudAdapterError(this.driverName, "LIST", `HTTP ${response.status}`);
      }

      let page: S3ListPage;
      try {
        page = parseS3ListPage(response.body);
      } catch (error) {
        throw new CasCloudAdapterError(this.driverName, "LIST", error instanceof Error ? error.message : "Invalid ListObjectsV2 response.");
      }

      for (const key of page.keys) {
        let decodedKey: string;
        try {
          decodedKey = decodeURIComponent(key);
        } catch {
          throw new CasCloudAdapterError(this.driverName, "LIST", "S3 returned an invalid URL-encoded object key.");
        }
        const relativeKey = decodedKey.startsWith(this.cfg.keyPrefix)
          ? decodedKey.slice(this.cfg.keyPrefix.length)
          : "";
        const digestMatch = relativeKey.match(/^[a-f\d]{2}\/([a-f\d]{64})$/i);
        const digest = digestMatch?.[1]?.toLowerCase();
        if (digest && digest.startsWith(digestPrefix)) digests.add(digest);
      }

      if (!page.isTruncated) return [...digests].sort();
      if (!page.nextContinuationToken) {
        throw new CasCloudAdapterError(this.driverName, "LIST", "Truncated response omitted its continuation token.");
      }
      continuationToken = page.nextContinuationToken;
    }

    throw new CasCloudAdapterError(
      this.driverName,
      "LIST",
      `Listing exceeded the bounded limit of ${S3_MAX_LIST_PAGES * S3_LIST_PAGE_SIZE} objects; narrow the prefix and retry.`,
    );
  }

  /** Checks bucket reachability with one bounded ListObjectsV2 request. */
  async checkHealth(): Promise<void> {
    let response: { status: number; body: Buffer };
    try {
      response = await this._s3ListRequest({
        "list-type": "2",
        "encoding-type": "url",
        "max-keys": "1",
        prefix: this.cfg.keyPrefix,
      });
    } catch (error) {
      throw new CasCloudAdapterError(
        this.driverName,
        "HEALTH",
        error instanceof Error ? error.name : "Request failed",
      );
    }

    if (response.status < 200 || response.status >= 300) {
      throw new CasCloudAdapterError(this.driverName, "HEALTH", `HTTP ${response.status}`);
    }

    try {
      parseS3ListPage(response.body);
    } catch (error) {
      throw new CasCloudAdapterError(
        this.driverName,
        "HEALTH",
        error instanceof Error ? error.message : "Invalid ListObjectsV2 response",
      );
    }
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

/** True only when a remote object store has been explicitly configured. */
export function isCasCloudStorageConfigured(): boolean {
  return getCasCloudAdapter().driverName !== "NullAdapter";
}

export type CasCloudStorageHealth = "not_configured" | "reachable" | "unavailable";

/** Verifies configured cloud storage with one bounded, non-mutating provider request. */
export async function probeCasCloudStorageHealth(
  adapter: Pick<CasCloudAdapter, "driverName" | "checkHealth"> = getCasCloudAdapter(),
): Promise<CasCloudStorageHealth> {
  if (adapter.driverName === "NullAdapter") return "not_configured";
  try {
    await adapter.checkHealth();
    return "reachable";
  } catch (error) {
    const adapterError = error instanceof CasCloudAdapterError ? error : null;
    const httpStatus = adapterError?.message.match(/\bHTTP (\d{3})\b/)?.[1];
    console.warn("[CAS-CLOUD] Health probe failed", {
      component: "cas-storage",
      check: "list-objects-v2",
      driver: adapter.driverName,
      operation: adapterError?.operation ?? "unknown",
      errorType: adapterError ? "CasCloudAdapterError" : error instanceof Error ? "Error" : "unknown",
      ...(httpStatus ? { httpStatus: Number(httpStatus) } : {}),
    });
    return "unavailable";
  }
}

function configureCasCloudAdapterFromEnvironment(): void {
  const r2Values = [
    process.env.CAS_R2_ACCOUNT_ID,
    process.env.CAS_R2_BUCKET,
    process.env.CAS_R2_ACCESS_KEY_ID,
    process.env.CAS_R2_SECRET_ACCESS_KEY,
  ];
  if (r2Values.every(Boolean)) {
    registerCasCloudAdapter("environment-r2", new R2CasAdapter({
      accountId: process.env.CAS_R2_ACCOUNT_ID!,
      bucket: process.env.CAS_R2_BUCKET!,
      accessKeyId: process.env.CAS_R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.CAS_R2_SECRET_ACCESS_KEY!,
      keyPrefix: process.env.CAS_R2_KEY_PREFIX ?? "cas/",
    }));
    return;
  }

  const s3Values = [
    process.env.CAS_S3_BUCKET,
    process.env.CAS_S3_ACCESS_KEY_ID,
    process.env.CAS_S3_SECRET_ACCESS_KEY,
  ];
  if (s3Values.every(Boolean)) {
    registerCasCloudAdapter("environment-s3", new S3CasAdapter({
      bucket: process.env.CAS_S3_BUCKET!,
      accessKeyId: process.env.CAS_S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.CAS_S3_SECRET_ACCESS_KEY!,
      region: process.env.CAS_S3_REGION ?? "us-east-1",
      endpoint: process.env.CAS_S3_ENDPOINT || undefined,
      keyPrefix: process.env.CAS_S3_KEY_PREFIX ?? "cas/",
      forcePathStyle: process.env.CAS_S3_FORCE_PATH_STYLE === "true",
    }));
    return;
  }

  const anyStorageConfiguration = [...r2Values, ...s3Values].some(Boolean);
  if (anyStorageConfiguration) {
    console.error("[CAS-CLOUD] Partial CAS object-store configuration detected; cloud storage is unavailable.");
  }
}

configureCasCloudAdapterFromEnvironment();

// ── Cloud Push / Fetch Helpers ─────────────────────────────────────────────────

/**
 * Pushes a blob to the configured Tier-3 cloud adapter.
 *
 * Design: awaited, idempotent, and explicit about missing or failed storage.
 *  - CAS guarantee means identical blobs never overwrite; `has()` short-circuits.
 *  - Errors are returned to the storage caller so it cannot report false success.
 */
export async function pushToCloudTier(
  digestHex: string,
  data: Buffer,
  meta?: CasCloudPutMeta
): Promise<{ success: boolean; url?: string; error?: string }> {
  const adapter = getCasCloudAdapter();
  if (adapter.driverName === "NullAdapter") {
    return { success: false, error: "No cloud CAS adapter is configured." };
  }

  try {
    const exists = await adapter.has(digestHex);
    if (exists) return { success: true };
    const url = await adapter.put(digestHex, data, meta);
    return { success: true, url };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "unknown cloud adapter failure";
    console.error(`[CAS-CLOUD] Push failed for ${digestHex}: ${msg}`);
    return { success: false, error: msg };
  }
}

/**
 * Fetches a blob from Tier-3 cloud by CAS URI or hex digest.
 * Used as last-resort fallback after Tier-1 (memory) and Tier-2 (disk) misses.
 * Returns null only when unconfigured or not found; provider failures propagate.
 */
export async function fetchFromCloudTier(uriOrDigest: string): Promise<Buffer | null> {
  const adapter = getCasCloudAdapter();
  if (adapter.driverName === "NullAdapter") return null;

  const parsed = parseCasUri(uriOrDigest);
  const digest = parsed ? parsed.digest : uriOrDigest.toLowerCase();

  try {
    return await adapter.get(digest);
  } catch (err: unknown) {
    if (err instanceof CasCloudBlobNotFoundError) return null;
    console.error(`[CAS-CLOUD] Fetch failed for ${digest}: ${err instanceof Error ? err.message : "unknown error"}`);
    throw err instanceof Error
      ? err
      : new CasCloudAdapterError(adapter.driverName, "GET", "Unknown adapter failure.");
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

  async checkHealth(): Promise<void> {}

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
