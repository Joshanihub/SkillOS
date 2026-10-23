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
import { randomUUID } from "node:crypto";
import {
  createTrusteePossessionChallengeMaterial,
  matchesTrusteeChallengeNonce,
  sha256Hex,
  verifyTrusteePossessionSignature,
} from "./trustee-possession";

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
  requireHardwareSigners: boolean;
  requireQuantumResistance: boolean;
  quantumPosture: string;
  minimumPqcParameterSet: string | null;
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
    requireHardwareSigners: row.requireHardwareSigners,
    requireQuantumResistance: row.requireQuantumResistance,
    quantumPosture: row.quantumPosture as ConsortiumPolicy["quantumPosture"],
    minimumPqcParameterSet: row.minimumPqcParameterSet as ConsortiumPolicy["minimumPqcParameterSet"],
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
        include: { trustees: { where: { status: { not: "REVOKED" } }, select: { did: true } } },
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
        include: { trustees: { where: { status: { not: "REVOKED" } }, select: { did: true } } },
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

/** Persist the durable policy first; caches are updated only after Postgres accepts the write. */
export async function savePolicy(policy: ConsortiumPolicy): Promise<void> {
  await persistPolicyRecord(prisma as unknown as PolicyPersistenceClient, policy);

  await redisSet(policyKey(policy.consortiumId), serialize(policy)).catch((error) => {
    console.warn("[ConsortiumStore] Redis policy cache write failed", {
      component: "consortium-policy-store",
      check: "redis-cache-write",
      errorType: error instanceof Error ? error.name : "unknown",
    });
  });
  memoryCache.set(policy.consortiumId, policy);
}

type PolicyPersistenceClient = {
  consortiumPolicy?: {
    upsert?: (args: Record<string, unknown>) => Promise<unknown>;
  };
};

/** Persist policy data or fail; callers must not treat cache-only state as committed. */
export async function persistPolicyRecord(
  client: PolicyPersistenceClient,
  policy: ConsortiumPolicy
): Promise<void> {
  const upsert = client.consortiumPolicy?.upsert;
  if (typeof upsert !== "function") {
    throw new Error("CONSORTIUM_POLICY_STORE_UNAVAILABLE: policy storage is not configured.");
  }

  try {
    await upsert({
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
        requireHardwareSigners: policy.requireHardwareSigners ?? false,
        requireQuantumResistance: policy.requireQuantumResistance ?? false,
        quantumPosture: policy.quantumPosture ?? "CLASSICAL",
        minimumPqcParameterSet: policy.minimumPqcParameterSet ?? null,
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
        requireHardwareSigners: policy.requireHardwareSigners ?? false,
        requireQuantumResistance: policy.requireQuantumResistance ?? false,
        quantumPosture: policy.quantumPosture ?? "CLASSICAL",
        minimumPqcParameterSet: policy.minimumPqcParameterSet ?? null,
        updatedBy: policy.updatedBy,
      },
    });
  } catch (error) {
    console.error("[ConsortiumStore] Policy persistence failed", {
      component: "consortium-policy-store",
      check: "postgres-upsert",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    throw new Error("CONSORTIUM_POLICY_PERSIST_FAILED: policy changes were not saved.", { cause: error });
  }
}

/**
 * Removes a consortium policy from all three tiers.
 * Returns true if the policy existed and was removed from at least one tier.
 */
export async function deletePolicy(consortiumId: string): Promise<boolean> {
  const deleteMany = (prisma as any)?.consortiumPolicy?.deleteMany;
  if (typeof deleteMany !== "function") {
    throw new Error("CONSORTIUM_POLICY_STORE_UNAVAILABLE: policy storage is not configured.");
  }

  let deletedCount: number;
  try {
    const deleted = await deleteMany({ where: { consortiumId } });
    deletedCount = deleted.count;
  } catch (error) {
    console.error("[ConsortiumStore] Policy deletion failed", {
      component: "consortium-policy-store",
      check: "postgres-delete",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    throw new Error("CONSORTIUM_POLICY_DELETE_FAILED: policy was not removed.", { cause: error });
  }

  memoryCache.delete(consortiumId);
  await redisDel(policyKey(consortiumId)).catch((error) => {
    console.warn("[ConsortiumStore] Redis policy cache delete failed", {
      component: "consortium-policy-store",
      check: "redis-cache-delete",
      errorType: error instanceof Error ? error.name : "unknown",
    });
  });
  return deletedCount > 0;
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
  await persistTrusteeRecord(prisma as unknown as TrusteePersistenceClient, params);
}

type TrusteePersistenceClient = {
  consortiumTrustee?: {
    upsert?: (args: Record<string, unknown>) => Promise<unknown>;
    findUnique?: (args: Record<string, unknown>) => Promise<{
      status: string;
      publicKeyHex: string;
      expiresAt: bigint;
    } | null>;
  };
};

/** Persist a trustee record or fail explicitly; absence of a Prisma delegate is not success. */
export async function persistTrusteeRecord(
  client: TrusteePersistenceClient,
  params: {
    consortiumId: string;
    did: string;
    name: string;
    role: string;
    publicKeyHex: string;
    certFingerprint?: string;
    contactEmail?: string;
    expiresAt: number;
    status?: "ACTIVE" | "PENDING_VERIFICATION";
  }
): Promise<void> {
  const upsert = client.consortiumTrustee?.upsert;
  if (typeof upsert !== "function") {
    throw new Error("CONSORTIUM_TRUSTEE_STORE_UNAVAILABLE: trustee storage is not configured.");
  }

  try {
    await upsert({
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
        status: params.status ?? "PENDING_VERIFICATION",
      },
      update: {
        name: params.name,
        role: params.role,
        publicKeyHex: params.publicKeyHex,
        certFingerprint: params.certFingerprint ?? null,
        contactEmail: params.contactEmail ?? null,
        expiresAt: BigInt(params.expiresAt),
        status: params.status ?? "PENDING_VERIFICATION",
      },
    });
  } catch (error) {
    console.error("[ConsortiumStore] Trustee persistence failed", {
      component: "consortium-trustee-store",
      check: "postgres-upsert",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    throw new Error("CONSORTIUM_TRUSTEE_PERSIST_FAILED: trustee enrollment was not saved.", { cause: error });
  }
}

type ConsortiumEnrollmentTransaction = PolicyPersistenceClient & TrusteePersistenceClient;
type TrusteeEnrollmentTransactionHost = {
  $transaction: <T>(callback: (transaction: ConsortiumEnrollmentTransaction) => Promise<T>) => Promise<T>;
};

type TrusteeProofTransactionHost = {
  $transaction: <T>(callback: (transaction: any) => Promise<T>) => Promise<T>;
};

/** Perform both writes inside the caller-provided Prisma transaction boundary. */
export async function persistTrusteeEnrollmentTransaction(
  transactionHost: TrusteeEnrollmentTransactionHost,
  params: {
    policy: ConsortiumPolicy;
    trustee: {
      consortiumId: string;
      did: string;
      name: string;
      role: string;
      publicKeyHex: string;
      certFingerprint?: string;
      contactEmail?: string;
      expiresAt: number;
    };
  }
): Promise<"ACTIVE" | "PENDING_VERIFICATION"> {
  return transactionHost.$transaction(async (transaction) => {
    if (typeof transaction.consortiumTrustee?.findUnique !== "function") {
      throw new Error("CONSORTIUM_TRUSTEE_STORE_UNAVAILABLE: trustee storage is not configured.");
    }
    const currentTrustee = await transaction.consortiumTrustee.findUnique({
      where: { consortiumId_did: { consortiumId: params.trustee.consortiumId, did: params.trustee.did } },
    });
    const keepVerifiedState = currentTrustee?.status === "ACTIVE" &&
      currentTrustee.publicKeyHex === params.trustee.publicKeyHex &&
      currentTrustee.expiresAt > BigInt(Math.floor(Date.now() / 1000));
    const status = keepVerifiedState ? "ACTIVE" : "PENDING_VERIFICATION";
    await persistPolicyRecord(transaction, params.policy);
    await persistTrusteeRecord(transaction, { ...params.trustee, status });
    return status;
  });
}

/** Commit policy and trustee together, then publish the new policy to caches. */
export async function saveTrusteeEnrollment(params: {
  policy: ConsortiumPolicy;
  trustee: {
    consortiumId: string;
    did: string;
    name: string;
    role: string;
    publicKeyHex: string;
    certFingerprint?: string;
    contactEmail?: string;
    expiresAt: number;
  };
}): Promise<"ACTIVE" | "PENDING_VERIFICATION"> {
  const transactionHost = prisma as unknown as Partial<TrusteeEnrollmentTransactionHost>;
  if (typeof transactionHost.$transaction !== "function") {
    throw new Error("CONSORTIUM_TRANSACTION_UNAVAILABLE: trustee configuration needs transactional storage.");
  }

  const status = await persistTrusteeEnrollmentTransaction(transactionHost as TrusteeEnrollmentTransactionHost, params);

  await redisSet(policyKey(params.policy.consortiumId), serialize(params.policy)).catch((error) => {
    console.warn("[ConsortiumStore] Redis policy cache write failed after trustee transaction", {
      component: "consortium-policy-store",
      check: "redis-cache-write",
      errorType: error instanceof Error ? error.name : "unknown",
    });
  });
  memoryCache.set(params.policy.consortiumId, params.policy);
  return status;
}

export async function revokeTrusteeConfiguration(params: {
  consortiumId: string;
  did: string;
  policy: ConsortiumPolicy;
}): Promise<void> {
  const database = prisma as any;
  if (typeof database.$transaction !== "function") {
    throw new Error("CONSORTIUM_TRANSACTION_UNAVAILABLE: trustee changes need transactional storage.");
  }
  await database.$transaction(async (transaction: any) => {
    const revoked = await transaction.consortiumTrustee.updateMany({
      where: {
        consortiumId: params.consortiumId,
        did: params.did,
        status: { in: ["ACTIVE", "PENDING_VERIFICATION"] },
      },
      data: { status: "REVOKED" },
    });
    if (revoked.count !== 1) {
      throw new Error("TRUSTEE_NOT_CONFIGURED: no active or pending trustee key matches this DID.");
    }
    await persistPolicyRecord(transaction, params.policy);
  });

  await redisSet(policyKey(params.consortiumId), serialize(params.policy)).catch((error) => {
    console.warn("[ConsortiumStore] Redis policy cache write failed after trustee revocation", {
      component: "consortium-policy-store",
      check: "redis-cache-write",
      errorType: error instanceof Error ? error.name : "unknown",
    });
  });
  memoryCache.set(params.consortiumId, params.policy);
}

export async function createTrusteePossessionChallenge(params: {
  consortiumId: string;
  did: string;
}, databaseClient: TrusteeProofTransactionHost = prisma as unknown as TrusteeProofTransactionHost): Promise<{ id: string; nonce: string; message: string; expiresAt: number }> {
  const database = databaseClient as any;
  if (typeof database.$transaction !== "function") {
    throw new Error("CONSORTIUM_TRANSACTION_UNAVAILABLE: trustee verification needs transactional storage.");
  }

  const id = randomUUID();
  const challenge = await database.$transaction(async (transaction: any) => {
    const trustee = await transaction.consortiumTrustee.findUnique({
      where: { consortiumId_did: { consortiumId: params.consortiumId, did: params.did } },
    });
    const now = Math.floor(Date.now() / 1000);
    if (!trustee || trustee.status !== "PENDING_VERIFICATION" || Number(trustee.expiresAt) <= now) {
      throw new Error("TRUSTEE_NOT_PENDING: only a current pending trustee key can request proof of possession.");
    }

    const material = createTrusteePossessionChallengeMaterial({
      id,
      consortiumId: params.consortiumId,
      did: params.did,
      publicKeyHex: trustee.publicKeyHex,
      nowSeconds: now,
    });
    await transaction.consortiumTrusteeChallenge.deleteMany({
      where: { consortiumId: params.consortiumId, did: params.did, consumedAt: null },
    });
    await transaction.consortiumTrusteeChallenge.create({
      data: {
        id,
        consortiumId: params.consortiumId,
        did: params.did,
        nonceHash: material.nonceHash,
        keyFingerprint: material.keyFingerprint,
        expiresAt: new Date(material.expiresAt * 1000),
      },
    });
    return material;
  });

  return { id, ...challenge };
}

export async function verifyAndActivateTrustee(params: {
  consortiumId: string;
  did: string;
  challengeId: string;
  nonce: string;
  signatureHex: string;
}, databaseClient: TrusteeProofTransactionHost = prisma as unknown as TrusteeProofTransactionHost): Promise<{ consortiumId: string; did: string; status: "ACTIVE" }> {
  const database = databaseClient as any;
  if (typeof database.$transaction !== "function") {
    throw new Error("CONSORTIUM_TRANSACTION_UNAVAILABLE: trustee verification needs transactional storage.");
  }

  return database.$transaction(async (transaction: any) => {
    const now = new Date();
    const challenge = await transaction.consortiumTrusteeChallenge.findUnique({
      where: { id: params.challengeId },
    });
    if (!challenge || challenge.consortiumId !== params.consortiumId || challenge.did !== params.did) {
      throw new Error("TRUSTEE_CHALLENGE_NOT_FOUND: issue a new challenge for this trustee.");
    }
    if (challenge.consumedAt) {
      throw new Error("TRUSTEE_CHALLENGE_ALREADY_USED: request a fresh challenge.");
    }
    if (challenge.expiresAt <= now) {
      throw new Error("TRUSTEE_CHALLENGE_EXPIRED: issue a new challenge and sign it before expiry.");
    }
    if (!matchesTrusteeChallengeNonce(params.nonce, challenge.nonceHash)) {
      throw new Error("TRUSTEE_CHALLENGE_NONCE_INVALID: the submitted nonce does not match this challenge.");
    }

    const trustee = await transaction.consortiumTrustee.findUnique({
      where: { consortiumId_did: { consortiumId: params.consortiumId, did: params.did } },
    });
    if (!trustee || trustee.status !== "PENDING_VERIFICATION" || Number(trustee.expiresAt) <= Math.floor(now.getTime() / 1000)) {
      throw new Error("TRUSTEE_NOT_PENDING: only a current pending trustee key can be activated.");
    }
    if (sha256Hex(trustee.publicKeyHex.toLowerCase()) !== challenge.keyFingerprint) {
      throw new Error("TRUSTEE_KEY_CHANGED: issue a new challenge for the current public key.");
    }

    const message = JSON.stringify({
      purpose: "skillos-trustee-possession-v1",
      challengeId: challenge.id,
      consortiumId: challenge.consortiumId,
      trusteeDid: challenge.did,
      nonce: params.nonce,
      expiresAt: Math.floor(challenge.expiresAt.getTime() / 1000),
    });
    if (!verifyTrusteePossessionSignature({
      publicKeyHex: trustee.publicKeyHex,
      signatureHex: params.signatureHex,
      message,
    })) {
      throw new Error("TRUSTEE_SIGNATURE_INVALID: the signature does not prove possession of this trustee key.");
    }

    const claimedChallenge = await transaction.consortiumTrusteeChallenge.updateMany({
      where: {
        id: params.challengeId,
        consumedAt: null,
        expiresAt: { gt: now },
        nonceHash: challenge.nonceHash,
      },
      data: { consumedAt: now },
    });
    if (claimedChallenge.count !== 1) {
      throw new Error("TRUSTEE_CHALLENGE_ALREADY_USED: request a fresh challenge.");
    }

    const activated = await transaction.consortiumTrustee.updateMany({
      where: {
        consortiumId: params.consortiumId,
        did: params.did,
        status: "PENDING_VERIFICATION",
        publicKeyHex: trustee.publicKeyHex,
        expiresAt: { gt: BigInt(Math.floor(now.getTime() / 1000)) },
      },
      data: { status: "ACTIVE" },
    });
    if (activated.count !== 1) {
      throw new Error("TRUSTEE_ACTIVATION_CONFLICT: trustee state changed; request a fresh challenge.");
    }

    return { consortiumId: params.consortiumId, did: params.did, status: "ACTIVE" as const };
  });
}

export async function listConsortiumTrusteeStates(consortiumId: string): Promise<Array<{
  did: string;
  name: string;
  role: string;
  status: string;
  expiresAt: string;
}>> {
  const trusteeModel = (prisma as any)?.consortiumTrustee;
  if (typeof trusteeModel?.findMany !== "function") {
    throw new Error("CONSORTIUM_TRUSTEE_STORE_UNAVAILABLE: trustee storage is not configured.");
  }
  const trustees = await trusteeModel.findMany({
    where: { consortiumId },
    select: { did: true, name: true, role: true, status: true, expiresAt: true },
    orderBy: { enrolledAt: "asc" },
  });
  return trustees.map((trustee: { did: string; name: string; role: string; status: string; expiresAt: bigint }) => ({
    did: trustee.did,
    name: trustee.name,
    role: trustee.role,
    status: trustee.status,
    expiresAt: trustee.expiresAt.toString(),
  }));
}

export async function listActiveTrusteeRecords(params: { consortiumId?: string }): Promise<Array<{
  did: string;
  name: string;
  role: string;
  publicKeyHex: string;
  expiresAt: number;
}>> {
  if (!params.consortiumId) return [];
  const trusteeModel = (prisma as any)?.consortiumTrustee;
  if (typeof trusteeModel?.findMany !== "function") {
    throw new Error("CONSORTIUM_TRUSTEE_STORE_UNAVAILABLE: trustee storage is not configured.");
  }
  const trustees = await trusteeModel.findMany({
    where: {
      consortiumId: params.consortiumId,
      status: "ACTIVE",
      expiresAt: { gt: BigInt(Math.floor(Date.now() / 1000)) },
    },
    select: { did: true, name: true, role: true, publicKeyHex: true, expiresAt: true },
    orderBy: { did: "asc" },
  });
  return trustees.map((trustee: { did: string; name: string; role: string; publicKeyHex: string; expiresAt: bigint }) => ({
    did: trustee.did,
    name: trustee.name,
    role: trustee.role,
    publicKeyHex: trustee.publicKeyHex,
    expiresAt: Number(trustee.expiresAt),
  }));
}

export async function loadActiveTrustee(params: { consortiumId?: string; did: string }): Promise<{
  did: string;
  name: string;
  role: string;
  publicKeyHex: string;
  expiresAt: number;
} | null> {
  // Trustee DIDs are unique only within a consortium. An unscoped lookup would
  // let an identity registered to one tenant authorize another tenant's order.
  if (!params.consortiumId) return null;
  const trusteeModel = (prisma as any)?.consortiumTrustee;
  if (typeof trusteeModel?.findFirst !== "function") return null;
  const trustee = await trusteeModel.findFirst({
    where: {
      did: params.did,
      status: "ACTIVE",
      expiresAt: { gt: BigInt(Math.floor(Date.now() / 1000)) },
      consortiumId: params.consortiumId,
    },
    select: { did: true, name: true, role: true, publicKeyHex: true, expiresAt: true },
  });
  if (!trustee) return null;
  return {
    did: trustee.did,
    name: trustee.name,
    role: trustee.role,
    publicKeyHex: trustee.publicKeyHex,
    expiresAt: Number(trustee.expiresAt),
  };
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
  if (!consortiumId) return null;
  // 1. Postgres lookup
  if ((prisma as any)?.consortiumTrustee?.findFirst) {
    try {
      const trustee = await (prisma as any).consortiumTrustee.findFirst({
        where: {
          did,
          status: "ACTIVE",
          consortiumId,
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
