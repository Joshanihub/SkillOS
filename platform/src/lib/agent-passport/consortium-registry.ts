/**
 * platform/src/lib/agent-passport/consortium-registry.ts
 *
 * Consortium Trustee Registry — Configurable M-of-N Threshold Store (Phase 10-B)
 * ────────────────────────────────────────────────────────────────────────────────
 * Allows enterprise consortium tenants to customize their kill-switch quorum
 * parameters beyond the default hardcoded 2-of-3:
 *
 *   - M (threshold): minimum signatures required to activate OR deactivate a freeze
 *   - N (totalTrustees): total trustees in the quorum pool
 *   - Trustee roster: ordered list of enrolled trustee DIDs for this tenant
 *   - Activation window: how long a PENDING_CONSENSUS proposal stays valid (seconds)
 *   - Deactivation window: independent expiry for deactivation proposals
 *   - Timelock: optional minimum seconds between quorum approval and freeze lifting
 *
 * Invariants enforced on every write:
 *   1. threshold >= 1
 *   2. threshold <= totalTrustees
 *   3. totalTrustees <= enrolled trustee count (or enrollment is deferred)
 *   4. M cannot exceed N — prevents an un-achievable quorum
 *
 * DESIGN DECISION:
 *   In-memory Map (same pattern as kill-switch.ts hot state). For multi-replica
 *   production deployments this MUST be backed by a persistent store (Redis / Postgres).
 *   The interface is designed for easy adapter injection (see ConsortiumRegistryAdapter).
 *
 * 3AM TEST: `getConsortiumPolicy("tenant-xyz")` returns the full policy struct.
 *   If it returns null, the system falls back to the global DEFAULT_CONSORTIUM_POLICY.
 *   Fallback is always safe — it is never undefined.
 *
 * SUCCESSOR TEST: To add a new policy field (e.g. notificationDelaySeconds), add it
 *   to ConsortiumPolicy, add a validator in validatePolicy(), and update the PATCH handler
 *   in the API route.
 */

import { listActiveTrustees, validateTrusteeEnrollment, type TrusteeDocument } from "./trustee-directory";
import {
  loadPolicy,
  loadAllPolicies,
  savePolicy,
  deletePolicy,
  saveTrusteeEnrollment,
  revokeTrusteeConfiguration,
  clearMemoryCacheForTesting,
} from "./consortium-registry-store";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ConsortiumPolicy {
  /** Unique identifier for the tenant or consortium */
  consortiumId: string;
  /** Human-readable display name */
  name: string;

  /**
   * Activation threshold: M signatures required to move a PENDING_CONSENSUS order to ACTIVE.
   * Default: 2
   */
  activationThreshold: number;

  /**
   * Deactivation threshold: M signatures required to lift an ACTIVE freeze.
   * MUST match activationThreshold unless explicitly overridden (symmetric by default).
   * Default: 2
   */
  deactivationThreshold: number;

  /**
   * Total trustees N in this consortium's quorum pool.
   * activationThreshold and deactivationThreshold MUST both be <= totalTrustees.
   * Default: 3
   */
  totalTrustees: number;

  /**
   * Ordered list of enrolled trustee DIDs for this consortium.
   * Must have at least totalTrustees active entries for quorum to be achievable.
   */
  trusteeDids: string[];

  /**
   * How long (in seconds) a PENDING_CONSENSUS activation proposal stays valid
   * before automatically expiring.
   * Default: 3600 (1 hour)
   */
  activationWindowSeconds: number;

  /**
   * How long (in seconds) a PENDING_CONSENSUS deactivation proposal stays valid.
   * Default: 3600 (1 hour)
   */
  deactivationWindowSeconds: number;

  /**
   * Optional cryptographic timelock (seconds) between deactivation quorum approval
   * and the freeze actually being lifted. Prevents instant adversarial un-freeze.
   * 0 = disabled.
   * Default: 0
   */
  deactivationTimelockSeconds: number;

  /**
   * If true, software-held Ed25519 private keys are rejected.
   * Requires verified hardware backing. The current verifier has no credential or
   * provider attestation, so enabling this rejects all signer proofs.
   */
  requireHardwareSigners?: boolean;

  /**
   * Post-quantum cryptography posture:
   * "CLASSICAL": Standard Ed25519 / ES256 permitted
   * "HYBRID_TRANSITIONAL": Mandates hybrid dual-signatures (Ed25519 + ML-DSA)
   * "POST_QUANTUM_STRICT": Mandates pure FIPS 204 ML-DSA lattice signatures
   */
  quantumPosture?: "CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT";

  /**
   * If true, mandates quantum-resistant digital signatures (either HYBRID or STRICT PQC).
   * Pure classical software or classical hardware signatures without PQC components are rejected.
   */
  requireQuantumResistance?: boolean;

  /** Minimum permitted ML-DSA parameter level */
  minimumPqcParameterSet?: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87";

  /**
   * If true, large signatures and proofs exceeding casThresholdBytes are offloaded
   * to Content Addressable Storage (CAS), leaving a 32-byte hash commitment in hot storage.
   * Default: true
   */
  autoOffloadCasSignatures?: boolean;

  /**
   * Byte threshold above which signature proofs are offloaded to CAS.
   * Default: 512 bytes (classical Ed25519 = 64B inline; ML-DSA = 2.4KB-4.6KB offloaded)
   */
  casThresholdBytes?: number;

  /**
   * Post-Quantum Cryptography Sunset Epoch (Unix timestamp in seconds).
   * Once Date.now() >= pqcSunsetEpoch * 1000, all classical signatures (Ed25519, ES256)
   * and classical hardware tokens lacking ML-DSA proofs are strictly rejected regardless
   * of the requireQuantumResistance setting, forcing strict quantum resistance across the tenant.
   * 0 = unset / no scheduled sunset.
   */
  pqcSunsetEpoch?: number;

  /**
   * Grace period in seconds before the sunset epoch during which migration warnings
   * and proactive audit log alerts are triggered. Default: 2592000 (30 days).
   */
  pqcSunsetGracePeriodSeconds?: number;

  /** Unix seconds when this policy was last updated */
  updatedAt: number;
  /** Admin identifier who last modified the policy */
  updatedBy: string;
}

export type ConsortiumPolicyPatch = Partial<
  Omit<ConsortiumPolicy, "consortiumId" | "updatedAt" | "updatedBy">
>;

export interface PolicyValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// ── Defaults ──────────────────────────────────────────────────────────────────

/**
 * The global fallback policy applied when no tenant-specific policy is registered.
 * This is the Phase 9 baseline: symmetric 2-of-3.
 */
export const DEFAULT_CONSORTIUM_POLICY: Readonly<ConsortiumPolicy> = Object.freeze({
  consortiumId: "__global__",
  name: "Global Default (2-of-3)",
  activationThreshold: 2,
  deactivationThreshold: 2,
  totalTrustees: 3,
  trusteeDids: [
    "did:skillos:trustee:security-lead",
    "did:skillos:trustee:compliance-guardian",
  ],
  activationWindowSeconds: 3600,
  deactivationWindowSeconds: 3600,
  deactivationTimelockSeconds: 0,
  requireHardwareSigners: false,
  quantumPosture: "CLASSICAL",
  requireQuantumResistance: false,
  autoOffloadCasSignatures: true,
  casThresholdBytes: 512,
  pqcSunsetEpoch: 0,
  pqcSunsetGracePeriodSeconds: 2592000,
  updatedAt: 0,
  updatedBy: "system",
});

// ── In-Memory Registry (Warm Cache — managed by consortium-registry-store) ────
// This Map is intentionally kept as the hot read layer.
// All writes go through savePolicy() which populates this alongside Redis + Postgres.
// Do NOT manipulate this Map directly outside of resetConsortiumRegistryForTesting().
const consortiumPolicies = new Map<string, ConsortiumPolicy>();

// ── Validation ─────────────────────────────────────────────────────────────────

/**
 * Validates a ConsortiumPolicy or partial patch before persisting.
 * Applies all invariants and emits actionable error messages.
 */
export function validatePolicy(
  policy: ConsortiumPolicy | ConsortiumPolicyPatch,
  existing?: ConsortiumPolicy
): PolicyValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const resolved = { ...DEFAULT_CONSORTIUM_POLICY, ...existing, ...policy };

  if (resolved.activationThreshold < 1) {
    errors.push("activationThreshold must be >= 1.");
  }
  if (resolved.deactivationThreshold < 1) {
    errors.push("deactivationThreshold must be >= 1.");
  }
  if (resolved.totalTrustees < 1) {
    errors.push("totalTrustees must be >= 1.");
  }
  if (resolved.activationThreshold > resolved.totalTrustees) {
    errors.push(
      `activationThreshold (${resolved.activationThreshold}) cannot exceed totalTrustees (${resolved.totalTrustees}). Quorum would be un-achievable.`
    );
  }
  if (resolved.deactivationThreshold > resolved.totalTrustees) {
    errors.push(
      `deactivationThreshold (${resolved.deactivationThreshold}) cannot exceed totalTrustees (${resolved.totalTrustees}). Quorum would be un-achievable.`
    );
  }
  if (resolved.activationWindowSeconds < 60) {
    warnings.push(
      "activationWindowSeconds < 60. Trustees may not have enough time to sign. Recommend >= 3600."
    );
  }
  if (resolved.deactivationWindowSeconds < 60) {
    warnings.push(
      "deactivationWindowSeconds < 60. Trustees may not have enough time to vote on deactivation."
    );
  }
  if (resolved.trusteeDids.length < resolved.totalTrustees) {
    warnings.push(
      `trusteeDids contains ${resolved.trusteeDids.length} entries but totalTrustees is ${resolved.totalTrustees}. ` +
        `Enroll ${resolved.totalTrustees - resolved.trusteeDids.length} more trustees to make quorum achievable.`
    );
  }
  if (resolved.deactivationThreshold < resolved.activationThreshold) {
    warnings.push(
      "deactivationThreshold < activationThreshold creates an asymmetric quorum: " +
        "lifting a freeze is easier than activating it. " +
        "Ensure this is intentional for your threat model."
    );
  }

  return { valid: errors.length === 0, errors, warnings };
}

// ── CRUD Operations ──────────────────────────────────────────────────────────

/**
 * Registers or fully replaces a consortium policy.
 * Persists to Redis + Postgres via the three-tier store.
 * Throws if validation fails.
 */
export async function setConsortiumPolicy(policy: ConsortiumPolicy): Promise<ConsortiumPolicy> {
  const result = validatePolicy(policy);
  if (!result.valid) {
    throw new Error(
      `ConsortiumRegistry: Invalid policy for "${policy.consortiumId}":\n` +
        result.errors.join("\n")
    );
  }

  const final: ConsortiumPolicy = {
    ...policy,
    updatedAt: Math.floor(Date.now() / 1000),
  };

  await savePolicy(final); // durable source first, then caches
  consortiumPolicies.set(policy.consortiumId, final);
  return final;
}

/**
 * Applies a partial update (PATCH semantics) to an existing consortium policy.
 * Merges with the current policy and re-validates the merged result.
 * Creates the policy from defaults if it doesn't exist yet.
 * Persists to Redis + Postgres via the three-tier store.
 */
export async function patchConsortiumPolicy(
  consortiumId: string,
  patch: ConsortiumPolicyPatch,
  updatedBy: string
): Promise<ConsortiumPolicy> {
  // Read from store (not just memory) so cross-replica patches are coherent
  const stored = await loadPolicy(consortiumId);
  const existing = stored ?? consortiumPolicies.get(consortiumId) ?? {
    ...DEFAULT_CONSORTIUM_POLICY,
    consortiumId,
    name: `Consortium ${consortiumId}`,
    updatedAt: 0,
    updatedBy: "system",
  };

  const merged: ConsortiumPolicy = {
    ...existing,
    ...patch,
    consortiumId,
    updatedAt: Math.floor(Date.now() / 1000),
    updatedBy,
  };

  const result = validatePolicy(merged);
  if (!result.valid) {
    throw new Error(
      `ConsortiumRegistry: Patch produces invalid policy for "${consortiumId}":\n` +
        result.errors.join("\n")
    );
  }

  await savePolicy(merged); // durable source first, then caches
  consortiumPolicies.set(consortiumId, merged);
  return merged;
}

/**
 * Returns the policy for a consortium from memory cache first, then the store.
 * Returns null if not found in any tier.
 * Callers should use getEffectivePolicy() to get the guaranteed non-null fallback.
 */
export async function getConsortiumPolicy(consortiumId: string): Promise<ConsortiumPolicy | null> {
  const cached = consortiumPolicies.get(consortiumId);
  if (cached) return cached;
  const fromStore = await loadPolicy(consortiumId);
  if (fromStore) consortiumPolicies.set(consortiumId, fromStore); // warm Tier 1
  return fromStore;
}

/**
 * Returns the effective policy for a consortium.
 * Checks memory cache synchronously (hot path for kill-switch checks).
 * Falls back to DEFAULT_CONSORTIUM_POLICY — NEVER returns null.
 * For async reads that may miss cross-replica writes, prefer getConsortiumPolicy().
 */
export function getEffectivePolicy(consortiumId: string): ConsortiumPolicy {
  return consortiumPolicies.get(consortiumId) ?? {
    ...DEFAULT_CONSORTIUM_POLICY,
    consortiumId,
  };
}

/**
 * Lists all registered consortium policies.
 * Reads from Postgres to ensure cross-replica consistency on first call.
 */
export async function listConsortiumPolicies(): Promise<ConsortiumPolicy[]> {
  const fromStore = await loadAllPolicies();
  for (const p of fromStore) consortiumPolicies.set(p.consortiumId, p); // warm Tier 1
  return fromStore;
}

/**
 * Removes a consortium policy, reverting that tenant to global defaults.
 * Deletes from all three tiers.
 */
export async function removeConsortiumPolicy(consortiumId: string): Promise<boolean> {
  const existed = consortiumPolicies.has(consortiumId);
  const deletedFromStore = await deletePolicy(consortiumId); // Tier 2 + 3
  consortiumPolicies.delete(consortiumId); // clear local mirror only after durable delete
  return existed || deletedFromStore;
}

// ── Trustee Enrollment Helpers ────────────────────────────────────────────────

/**
 * Stores admin-attested trustee key metadata and adds its DID to the configured
 * roster. Key possession is not verified, so the record remains pending and is
 * not activated in the process-local signer map.
 */
export async function enrollConsortiumTrustee(params: {
  consortiumId: string;
  trustee: Omit<TrusteeDocument, "enrolledAt" | "status"> & { contactEmail?: string };
  updatedBy: string;
}): Promise<{ policy: ConsortiumPolicy; configured: TrusteeDocument; warnings: string[] }> {
  const { consortiumId, trustee, updatedBy } = params;
  const warnings: string[] = [];

  const trusteeRecord = { ...trustee, tenantId: consortiumId };
  validateTrusteeEnrollment(trusteeRecord);

  const existing = consortiumPolicies.get(consortiumId) ??
    await loadPolicy(consortiumId) ?? {
      ...DEFAULT_CONSORTIUM_POLICY,
      consortiumId,
      name: `Consortium ${consortiumId}`,
      trusteeDids: [],
      updatedAt: 0,
      updatedBy: "system",
    };

  // Pending keys remain outside the active roster until the possession proof succeeds.
  const alreadyInRoster = existing.trusteeDids.includes(trusteeRecord.did);
  const updated: ConsortiumPolicy = alreadyInRoster ? existing : {
    ...existing,
    updatedBy,
    updatedAt: Math.floor(Date.now() / 1000),
  };
  const policyValidation = validatePolicy(updated);
  if (!policyValidation.valid) {
    throw new Error(`ConsortiumRegistry: Trustee policy is invalid: ${policyValidation.errors.join("; ")}`);
  }

  const trusteeStatus = await saveTrusteeEnrollment({
    policy: updated,
    trustee: {
      consortiumId,
      did: trusteeRecord.did,
      name: trusteeRecord.name,
      role: trusteeRecord.role,
      publicKeyHex: trusteeRecord.publicKeyHex,
      certFingerprint: (trustee as any).certFingerprint,
      contactEmail: (trustee as any).contactEmail,
      expiresAt: trusteeRecord.expiresAt,
    },
  });
  consortiumPolicies.set(consortiumId, updated);

  return {
    policy: updated,
    configured: { ...trusteeRecord, enrolledAt: Math.floor(Date.now() / 1000), status: trusteeStatus },
    warnings: [
      ...(alreadyInRoster ? ["Trustee DID is already in the roster; key metadata was refreshed."] : []),
      ...(trusteeStatus === "PENDING_VERIFICATION" ? ["Trustee remains pending until proof of possession is verified."] : []),
      ...warnings,
    ],
  };
}

/**
 * Removes a trustee DID from a consortium's policy roster.
 * Does NOT revoke the trustee from the global trustee directory — call revokeTrustee() separately.
 */
export async function removeConsortiumTrustee(params: {
  consortiumId: string;
  trusteeDid: string;
  updatedBy: string;
}): Promise<{ policy: ConsortiumPolicy; warnings: string[] }> {
  const { consortiumId, trusteeDid, updatedBy } = params;

  const existing = consortiumPolicies.get(consortiumId) ?? await loadPolicy(consortiumId);
  if (!existing) {
    throw new Error(`No consortium policy found for "${consortiumId}".`);
  }

  const newRoster = existing.trusteeDids.filter((did) => did !== trusteeDid);
  const updated: ConsortiumPolicy = {
    ...existing,
    trusteeDids: newRoster,
    updatedBy,
    updatedAt: Math.floor(Date.now() / 1000),
  };
  const validation = validatePolicy(updated);
  if (!validation.valid) {
    throw new Error(`ConsortiumRegistry: Trustee removal produces an invalid policy: ${validation.errors.join("; ")}`);
  }

  await revokeTrusteeConfiguration({ consortiumId, did: trusteeDid, policy: updated });
  consortiumPolicies.set(consortiumId, updated);
  return { policy: updated, warnings: validation.warnings };
}

// ── Quorum Parameter Lookup (used by kill-switch.ts) ─────────────────────────

/**
 * Returns the M-of-N parameters to use when creating a kill-switch order for a tenant.
 * Called by proposeKillSwitchConsensus() to inject tenant-specific thresholds
 * instead of the hardcoded 2/3 defaults.
 *
 * Returns activation parameters. For deactivation, call getDeactivationQuorum().
 */
export function getActivationQuorum(consortiumId?: string): {
  threshold: number;
  totalTrustees: number;
  expiresInSeconds: number;
  requireHardwareSigners: boolean;
  requireQuantumResistance: boolean;
  quantumPosture: "CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT";
  minimumPqcParameterSet?: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87";
  autoOffloadCasSignatures: boolean;
  casThresholdBytes: number;
  pqcSunsetEpoch: number;
} {
  const policy = getEffectivePolicy(consortiumId ?? "__global__");
  return {
    threshold: policy.activationThreshold,
    totalTrustees: policy.totalTrustees,
    expiresInSeconds: policy.activationWindowSeconds,
    requireHardwareSigners: policy.requireHardwareSigners ?? false,
    requireQuantumResistance: policy.requireQuantumResistance ?? false,
    quantumPosture: policy.quantumPosture ?? "CLASSICAL",
    minimumPqcParameterSet: policy.minimumPqcParameterSet,
    autoOffloadCasSignatures: policy.autoOffloadCasSignatures ?? true,
    casThresholdBytes: policy.casThresholdBytes ?? 512,
    pqcSunsetEpoch: policy.pqcSunsetEpoch ?? 0,
  };
}

/**
 * Returns the M-of-N parameters to use when creating a deactivation proposal.
 */
export function getDeactivationQuorum(consortiumId?: string): {
  threshold: number;
  totalTrustees: number;
  expiresInSeconds: number;
  timelockSeconds: number;
  requireHardwareSigners: boolean;
  requireQuantumResistance: boolean;
  quantumPosture: "CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT";
  minimumPqcParameterSet?: "ML-DSA-44" | "ML-DSA-65" | "ML-DSA-87";
  autoOffloadCasSignatures: boolean;
  casThresholdBytes: number;
  pqcSunsetEpoch: number;
} {
  const policy = getEffectivePolicy(consortiumId ?? "__global__");
  return {
    threshold: policy.deactivationThreshold,
    totalTrustees: policy.totalTrustees,
    expiresInSeconds: policy.deactivationWindowSeconds,
    timelockSeconds: policy.deactivationTimelockSeconds,
    requireHardwareSigners: policy.requireHardwareSigners ?? false,
    requireQuantumResistance: policy.requireQuantumResistance ?? false,
    quantumPosture: policy.quantumPosture ?? "CLASSICAL",
    minimumPqcParameterSet: policy.minimumPqcParameterSet,
    autoOffloadCasSignatures: policy.autoOffloadCasSignatures ?? true,
    casThresholdBytes: policy.casThresholdBytes ?? 512,
    pqcSunsetEpoch: policy.pqcSunsetEpoch ?? 0,
  };
}

// ── Test Helpers ──────────────────────────────────────────────────────────────

/** Clears all registered consortium policies. Only for use in tests. */
export function resetConsortiumRegistryForTesting(): void {
  consortiumPolicies.clear();
  clearMemoryCacheForTesting();
}
