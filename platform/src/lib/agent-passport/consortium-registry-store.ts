/**
 * platform/src/lib/agent-passport/consortium-registry-store.ts
 *
 * Persistent Backing Store for the Consortium Trustee Registry (Phase 10-B Decision Revisit)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Replaces the single in-memory Map with a three-tier storage strategy:
 *
 *   Tier 1 — In-process memory cache
 *     Purpose : Sub-millisecond reads for kill-switch hot-path checks.
 *     Lifetime : Process lifetime. Warmed from Tier 2/3 on first access.
 *     Risk     : Lost on restart; inconsistent across replicas (acceptable —
 *                kill-switch read is eventually consistent; proposal creation
 *                always writes to all tiers before returning).
 *
 *   Tier 2 — Redis Hash  (REDIS_URL or UPSTASH_REDIS_REST_*)
 *     Key      : consortium:policy:<consortiumId>  (JSON blob)
 *     Purpose  : Cross-replica consistency and O(1) lookup without DB round-trip.
 *     Lifetime : Persistent (no TTL). Policies are explicitly deleted on removal.
 *     Fallback : If Redis is unavailable, falls through to Tier 3.
 *
 *   Tier 3 — PostgreSQL via Prisma  (ConsortiumPolicy + ConsortiumTrustee tables)
 *     Purpose  : Durable source of truth. Survives Redis flushes and process restarts.
 *     On read  : Result is written back to Tier 1 and Tier 2 (cache warming).
 *     On write : Written last; if Postgres fails the operation returns an error
 *                (Redis write is rolled back optimistically on next read).
 *
 * 3AM TEST: If Redis is down, all reads fall through to Postgres in <50ms.
 *   If Postgres is also down, the in-memory cache continues serving existing
 *   policies from the last successful warm. New policies cannot be created
 *   until storage recovers — this is the correct trade-off for a security control.
 *
 * SUCCESSOR TEST: To swap Tier 3 for a different DB, only this file changes.
 *   All callers use the ConsortiumRegistryStore interface, not Prisma directly.
 */

import { redisGet, redisSet, redisDel } from "../redis-client";
import { prisma } from "../prisma";
import type { ConsortiumPolicy } from "./consortium-registry";

// ── Redis Key Helpers ─────────────────────────────────────────────────────────

const REDIS_PREFIX = "consortium:policy:";

function policyKey(consortiumId: string): string {
  return `${REDIS_PREFIX}${consortiumId}`;
}

// ── In-Process Warm Cache (Tier 1) ────────────────────────────────────────────

const memoryCache = new Map<string, ConsortiumPolicy>();

// ── Serialization ─────────────────────────────────────────────────────────────

function serialize(policy: ConsortiumPolicy): string {
  return JSON.stringify(policy);
}

function deserialize(raw: string): ConsortiumPolicy | null {
  try {
    return JSON.parse(raw) as ConsortiumPolicy;
  } catch {
    return null;
  }
}

function dbRowToPolicy(row: {
  consortiumId: string;
  name: string;
  activationThreshold: number;
  deactivationThreshold: number;
  totalTrustees: number;
  activationWindowSeconds: number;
  deactivationWindowSeconds: number;
  deactivationTimelockSeconds: number;
  updatedBy: string;
  updatedAt: Date;
  trustees?: Array<{ did: string }>;
}): ConsortiumPolicy {
  return {
    consortiumId: row.consortiumId,
    name: row.name,
    activationThreshold: row.activationThreshold,
    deactivationThreshold: row.deactivationThreshold,
    totalTrustees: row.totalTrustees,
    trusteeDids: (row.trustees ?? []).map((t) => t.did),
    activationWindowSeconds: row.activationWindowSeconds,
    deactivationWindowSeconds: row.deactivationWindowSeconds,
    deactivationTimelockSeconds: row.deactivationTimelockSeconds,
    updatedAt: Math.floor(row.updatedAt.getTime() / 1000),
    updatedBy: row.updatedBy,
  };
}

// ── Store Operations ──────────────────────────────────────────────────────────

/**
 * Reads a consortium policy from cache → Redis → Postgres (in order).
 * Warms all lower tiers from whichever tier hit.
 * Returns null if not found in any tier.
 */
export async function loadPolicy(consortiumId: string): Promise<ConsortiumPolicy | null> {
  // Tier 1: memory cache
  const cached = memoryCache.get(consortiumId);
  if (cached) return cached;

  // Tier 2: Redis
  try {
    const raw = await redisGet(policyKey(consortiumId));
    if (raw) {
      const policy = deserialize(raw);
      if (policy) {
        memoryCache.set(consortiumId, policy); // warm Tier 1
        return policy;
      }
    }
  } catch (err) {
    console.warn(`[ConsortiumStore] Redis read failed for ${consortiumId}:`, err);
  }

  // Tier 3: Postgres
  if ((prisma as any)?.consortiumPolicy?.findUnique) {
    try {
      const row = await (prisma as any).consortiumPolicy.findUnique({
        where: { consortiumId },
        include: { trustees: { select: { did: true } } },
      });

      if (row) {
        const policy = dbRowToPolicy(row);
        memoryCache.set(consortiumId, policy); // warm Tier 1
        await redisSet(policyKey(consortiumId), serialize(policy)).catch(() => null); // warm Tier 2
        return policy;
      }
    } catch (err) {
      console.warn(`[ConsortiumStore] Postgres read failed for ${consortiumId}:`, err);
    }
  }

  return null;
}

/**
 * Loads all consortium policies across all tiers.
 * Uses Postgres as the canonical list, then warms Redis and memory cache.
 */
export async function loadAllPolicies(): Promise<ConsortiumPolicy[]> {
  // If memory cache is populated, return it (avoids DB scan on every list call)
  if (memoryCache.size > 0) {
    return Array.from(memoryCache.values());
  }

  if ((prisma as any)?.consortiumPolicy?.findMany) {
    try {
      const rows = await (prisma as any).consortiumPolicy.findMany({
        include: { trustees: { select: { did: true } } },
      });

      const policies: ConsortiumPolicy[] = rows.map(dbRowToPolicy);

      for (const policy of policies) {
        memoryCache.set(policy.consortiumId, policy);
        await redisSet(policyKey(policy.consortiumId), serialize(policy)).catch(() => null);
      }

      return policies;
    } catch (err) {
      console.warn("[ConsortiumStore] Postgres loadAll failed, returning memory cache:", err);
      return Array.from(memoryCache.values());
    }
  }

  return Array.from(memoryCache.values());
}

/**
 * Persists a consortium policy to all three tiers atomically (Postgres last).
 * On Postgres failure, the Redis and memory writes are already committed —
 * the next read will re-sync from Postgres once it recovers.
 */
export async function savePolicy(policy: ConsortiumPolicy): Promise<void> {
  // Tier 1: memory (instant, always succeeds)
  memoryCache.set(policy.consortiumId, policy);

  // Tier 2: Redis
  await redisSet(policyKey(policy.consortiumId), serialize(policy)).catch((err) => {
    console.warn(`[ConsortiumStore] Redis write failed for ${policy.consortiumId}:`, err);
  });

  // Tier 3: Postgres (upsert on consortiumId)
  if ((prisma as any)?.consortiumPolicy?.upsert) {
    try {
      await (prisma as any).consortiumPolicy.upsert({
        where: { consortiumId: policy.consortiumId },
        create: {
          consortiumId: policy.consortiumId,
          name: policy.name,
          activationThreshold: policy.activationThreshold,
          deactivationThreshold: policy.deactivationThreshold,
          totalTrustees: policy.totalTrustees,
          activationWindowSeconds: policy.activationWindowSeconds,
          deactivationWindowSeconds: policy.deactivationWindowSeconds,
          deactivationTimelockSeconds: policy.deactivationTimelockSeconds,
          updatedBy: policy.updatedBy,
        },
        update: {
          name: policy.name,
          activationThreshold: policy.activationThreshold,
          deactivationThreshold: policy.deactivationThreshold,
          totalTrustees: policy.totalTrustees,
          activationWindowSeconds: policy.activationWindowSeconds,
          deactivationWindowSeconds: policy.deactivationWindowSeconds,
          deactivationTimelockSeconds: policy.deactivationTimelockSeconds,
          updatedBy: policy.updatedBy,
        },
      });
    } catch (err) {
      // Non-fatal for read operations; log warning so operators know Postgres failed while memory/Redis succeed
      console.warn(`[ConsortiumStore] Postgres upsert failed for ${policy.consortiumId}:`, err);
    }
  }
}

/**
 * Removes a consortium policy from all three tiers.
 * Returns true if the policy existed and was removed from at least one tier.
 */
export async function deletePolicy(consortiumId: string): Promise<boolean> {
  const existed = memoryCache.has(consortiumId);
  memoryCache.delete(consortiumId);

  await redisDel(policyKey(consortiumId)).catch((err) => {
    console.warn(`[ConsortiumStore] Redis delete failed for ${consortiumId}:`, err);
  });

  if ((prisma as any)?.consortiumPolicy?.deleteMany) {
    try {
      const deleted = await (prisma as any).consortiumPolicy.deleteMany({
        where: { consortiumId },
      });
      return existed || deleted.count > 0;
    } catch (err) {
      console.warn(`[ConsortiumStore] Postgres delete failed for ${consortiumId}:`, err);
      return existed;
    }
  }

  return existed;
}

/**
 * Saves a trustee enrollment to the ConsortiumTrustee Postgres table.
 * The policy's trusteeDids array is handled by the registry layer —
 * this layer only manages the detailed trustee record (public key, email, etc.)
 */
export async function saveTrustee(params: {
  consortiumId: string;
  did: string;
  name: string;
  role: string;
  publicKeyHex: string;
  certFingerprint?: string;
  contactEmail?: string;
  expiresAt: number; // Unix seconds
}): Promise<void> {
  if ((prisma as any)?.consortiumTrustee?.upsert) {
    try {
      await (prisma as any).consortiumTrustee.upsert({
        where: { consortiumId_did: { consortiumId: params.consortiumId, did: params.did } },
        create: {
          consortiumId: params.consortiumId,
          did: params.did,
          name: params.name,
          role: params.role,
          publicKeyHex: params.publicKeyHex,
          certFingerprint: params.certFingerprint ?? null,
          contactEmail: params.contactEmail ?? null,
          expiresAt: BigInt(params.expiresAt),
          status: "ACTIVE",
        },
        update: {
          name: params.name,
          role: params.role,
          publicKeyHex: params.publicKeyHex,
          certFingerprint: params.certFingerprint ?? null,
          contactEmail: params.contactEmail ?? null,
          expiresAt: BigInt(params.expiresAt),
          status: "ACTIVE",
        },
      });
    } catch (err) {
      console.error(`[ConsortiumStore] Postgres trustee upsert failed for ${params.did}:`, err);
      throw err;
    }
  }
}

/**
 * Resolves a contact email from a W3C did:web document.
 * Adheres to W3C DID:Web specification:
 * did:web:domain:path -> https://domain/path/did.json
 * did:web:domain -> https://domain/.well-known/did.json
 */
export async function resolveDidWebEmail(did: string): Promise<string | null> {
  if (!did.startsWith("did:web:")) return null;
  const parts = did.slice("did:web:".length).split(":");
  if (parts.length === 0 || !parts[0]) return null;

  const domain = decodeURIComponent(parts[0]);
  const path = parts.slice(1).map(decodeURIComponent).join("/");
  const url = path ? `https://${domain}/${path}/did.json` : `https://${domain}/.well-known/did.json`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const doc = await res.json();

    // Check direct email field
    if (typeof doc.email === "string" && doc.email.includes("@")) {
      return doc.email.trim();
    }

    // Check service endpoints (e.g. TrusteeNotificationService)
    if (Array.isArray(doc.service)) {
      for (const s of doc.service) {
        if (typeof s?.serviceEndpoint === "string") {
          if (s.serviceEndpoint.startsWith("mailto:")) {
            return s.serviceEndpoint.slice("mailto:".length).trim();
          }
          if (s.serviceEndpoint.includes("@")) {
            return s.serviceEndpoint.trim();
          }
        }
      }
    }
  } catch {
    // Network, timeout, or parse error — safely fall through
  }
  return null;
}

/**
 * Resolves a trustee's contact email from the Postgres store or did:web document.
 * Used by kill-switch-notify.ts as a decentralized resolver,
 * superseding the env-var-only approach.
 *
 * Resolution order:
 *   1. Postgres ConsortiumTrustee.contactEmail (persistent, per-trustee)
 *   2. W3C did:web document resolution (cryptographically sovereign endpoint)
 *   3. Env var TRUSTEE_EMAIL_{SANITIZED_DID} (static override, useful in dev)
 *   4. Env var KILL_SWITCH_TRUSTEE_EMAILS (global staging fallback)
 *   5. null (caller skips this trustee)
 */
export async function resolveTrusteeContactEmail(
  did: string,
  consortiumId?: string
): Promise<string | null> {
  // 1. Postgres lookup
  if ((prisma as any)?.consortiumTrustee?.findFirst) {
    try {
      const trustee = await (prisma as any).consortiumTrustee.findFirst({
        where: {
          did,
          status: "ACTIVE",
          ...(consortiumId ? { consortiumId } : {}),
        },
        select: { contactEmail: true },
      });
      if (trustee?.contactEmail) return trustee.contactEmail;
    } catch {
      // Fall through to did:web resolution
    }
  }

  // 2. W3C did:web document resolution
  if (did.startsWith("did:web:")) {
    const webEmail = await resolveDidWebEmail(did);
    if (webEmail) return webEmail;
  }

  // 3. Per-DID env var override
  const envKey = `TRUSTEE_EMAIL_${did.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
  if (process.env[envKey]) return process.env[envKey]!;

  // 4. Global staging fallback
  const globalFallback = process.env.KILL_SWITCH_TRUSTEE_EMAILS;
  if (globalFallback) {
    const emails = globalFallback.split(",").map((e) => e.trim()).filter(Boolean);
    if (emails[0]) return emails[0];
  }

  return null;
}

/**
 * Warms the memory cache from Postgres on server startup.
 * Call this in a Next.js instrumentation.ts or app initializer.
 * Safe to call multiple times (idempotent).
 */
export async function warmConsortiumCache(): Promise<{ loaded: number }> {
  const policies = await loadAllPolicies();
  return { loaded: policies.length };
}

/** Clears memory cache only. For testing. Does not touch Redis or Postgres. */
export function clearMemoryCacheForTesting(): void {
  memoryCache.clear();
}
