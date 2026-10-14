/**
 * Cross-Consortium Federated DID Resolution — Phase 36
 *
 * Implements a multi-registry DID resolver that queries sovereign consortium
 * DID registries in priority order, merges conflicting DID Documents via
 * a deterministic last-writer-wins policy on `updated` timestamp, and caches
 * resolved documents with configurable TTL.
 *
 * Design:
 *   - RegistryAdapter: pluggable per-consortium resolution endpoint
 *   - DID Document merge: additive (non-conflicting keys union) + timestamp LWW
 *   - Cache: in-memory with TTL; production deployments should swap for Redis
 *   - Attestation: resolved DID Documents are signed by the federating authority
 *     so downstream verifiers do not need to contact every registry directly
 */

import { createHash } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

// ── Registry Adapter ─────────────────────────────────────────────────────────

export interface DidRegistryAdapter {
  registryId: string;
  /** Priority: lower number = queried first. */
  priority: number;
  resolve(did: string): Promise<DidDocument | null>;
}

// ── W3C DID Document (simplified subset) ────────────────────────────────────

export interface DidVerificationMethod {
  id: string;
  type: string;
  controller: string;
  publicKeyHex: string;
}

export interface DidServiceEndpoint {
  id: string;
  type: string;
  serviceEndpoint: string;
}

export interface DidDocument {
  "@context": string[];
  id: string;
  verificationMethod: DidVerificationMethod[];
  authentication: string[];
  assertionMethod: string[];
  service: DidServiceEndpoint[];
  /** Unix epoch ms of last update — used for LWW conflict resolution. */
  updated: number;
  /** Issuing registry ID. */
  registryId: string;
}

// ── Federation Result ────────────────────────────────────────────────────────

export interface FederatedDidResolutionResult {
  did: string;
  resolvedDocument: DidDocument;
  /** Which registry ultimately won (or "MERGED" for multi-registry merge). */
  sourceRegistryId: string;
  /** All registries that returned a document. */
  consultedRegistries: string[];
  /** True if documents from multiple registries were merged. */
  merged: boolean;
  resolvedAt: number;
  cacheHit: boolean;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

// ── In-Memory TTL Cache ──────────────────────────────────────────────────────

interface CacheEntry {
  result: FederatedDidResolutionResult;
  expiresAt: number;
}

const _cache = new Map<string, CacheEntry>();

export function clearDidFederationCacheForTesting(): void {
  _cache.clear();
}

// ── Merge Logic ──────────────────────────────────────────────────────────────

/**
 * Merges two DID Documents using additive union for keys/services and
 * last-writer-wins (LWW) on `updated` timestamp for the base document.
 */
export function mergeDidDocuments(primary: DidDocument, secondary: DidDocument): DidDocument {
  // LWW base: whichever was updated more recently wins structural fields
  const base = primary.updated >= secondary.updated ? primary : secondary;
  const other = base === primary ? secondary : primary;

  // Union verification methods (deduplicate by id)
  const vmMap = new Map<string, DidVerificationMethod>();
  for (const vm of [...other.verificationMethod, ...base.verificationMethod]) {
    vmMap.set(vm.id, vm);
  }

  // Union authentication / assertionMethod refs
  const authSet = new Set([...other.authentication, ...base.authentication]);
  const assertSet = new Set([...other.assertionMethod, ...base.assertionMethod]);

  // Union service endpoints (deduplicate by id)
  const svcMap = new Map<string, DidServiceEndpoint>();
  for (const svc of [...other.service, ...base.service]) {
    svcMap.set(svc.id, svc);
  }

  return {
    "@context": base["@context"],
    id: base.id,
    verificationMethod: Array.from(vmMap.values()),
    authentication: Array.from(authSet),
    assertionMethod: Array.from(assertSet),
    service: Array.from(svcMap.values()),
    updated: Math.max(primary.updated, secondary.updated),
    registryId: "MERGED",
  };
}

// ── Federated Resolver ───────────────────────────────────────────────────────

/**
 * Resolves a DID across multiple consortium registries in priority order.
 * Results are cached by TTL and signed by the federating authority.
 */
export async function federatedDidResolve(params: {
  did: string;
  registries: DidRegistryAdapter[];
  ttlSeconds?: number;
  federationSigner: { privateKey: Buffer; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<FederatedDidResolutionResult> {
  const { did, registries, ttlSeconds = 300, federationSigner, pqcSigner } = params;

  // Cache lookup
  const cached = _cache.get(did);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, cacheHit: true };
  }

  // Sort registries by priority ascending
  const sortedRegistries = [...registries].sort((a, b) => a.priority - b.priority);

  const results: Array<{ registryId: string; doc: DidDocument }> = [];

  for (const registry of sortedRegistries) {
    try {
      const doc = await registry.resolve(did);
      if (doc) {
        results.push({ registryId: registry.registryId, doc });
      }
    } catch {
      // Registry unavailable — continue to next
    }
  }

  if (results.length === 0) {
    throw new Error(`DID not found in any registry: ${did}`);
  }

  let resolvedDocument: DidDocument;
  let sourceRegistryId: string;
  let merged = false;

  if (results.length === 1) {
    resolvedDocument = results[0]!.doc;
    sourceRegistryId = results[0]!.registryId;
  } else {
    // Merge all results pairwise
    resolvedDocument = results[0]!.doc;
    for (let i = 1; i < results.length; i++) {
      resolvedDocument = mergeDidDocuments(resolvedDocument, results[i]!.doc);
    }
    sourceRegistryId = "MERGED";
    merged = true;
  }

  // Compute document fingerprint for attestation
  const docDigest = createHash("sha256")
    .update(JSON.stringify({ did, doc: resolvedDocument }))
    .digest("hex");

  const sigPayload = Buffer.from(docDigest);
  const classicalSignatureHex = await signPayload(sigPayload, federationSigner.privateKey);

  let pqcSignatureHex: string | undefined;
  if (pqcSigner) {
    const pqcSig = await signMLDSA(sigPayload, pqcSigner.privateKeyHex);
    pqcSignatureHex = pqcSig.signatureHex;
  }

  const result: FederatedDidResolutionResult = {
    did,
    resolvedDocument,
    sourceRegistryId,
    consultedRegistries: results.map((r) => r.registryId),
    merged,
    resolvedAt: Date.now(),
    cacheHit: false,
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: federationSigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };

  _cache.set(did, { result, expiresAt: Date.now() + ttlSeconds * 1000 });
  return result;
}

/**
 * Verifies the federating authority's attestation over a resolved DID Document.
 */
export async function verifyFederatedResolution(
  result: FederatedDidResolutionResult
): Promise<{ valid: boolean; reason?: string }> {
  const docDigest = createHash("sha256")
    .update(JSON.stringify({ did: result.did, doc: result.resolvedDocument }))
    .digest("hex");

  const sigPayload = Buffer.from(docDigest);

  const classicalValid = await verifySignature(
    sigPayload,
    result.notaryAttestation.classicalSignatureHex,
    result.notaryAttestation.classicalPublicKeyHex
  );

  if (!classicalValid) return { valid: false, reason: "Classical federation signature invalid." };

  if (result.notaryAttestation.pqcSignatureHex && result.notaryAttestation.pqcPublicKeyHex) {
    const pqcValid = await verifyMLDSA(
      sigPayload,
      result.notaryAttestation.pqcSignatureHex,
      result.notaryAttestation.pqcPublicKeyHex
    );
    if (!pqcValid) return { valid: false, reason: "PQC ML-DSA federation signature invalid." };
  }

  return { valid: true };
}
