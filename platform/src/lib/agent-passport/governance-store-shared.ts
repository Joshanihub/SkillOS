import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { verifySignature } from "./crypto";

// Hosted governance writes use bounded pool acquisition and transaction time.
export const GOVERNANCE_TRANSACTION_OPTIONS = {
  maxWait: 10_000,
  timeout: 15_000,
} as const;

export type GovernanceDatabase = Prisma.TransactionClient | PrismaClient;
export type GovernanceQuorumKind = "activation" | "deactivation" | "general";

export class GovernanceStoreError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GovernanceStoreError";
  }
}

export interface EligibleTrustee {
  did: string;
  publicKeyHex: string;
  expiresAt: number;
}

export interface TrusteeSnapshot {
  threshold: number;
  totalTrustees: number;
  eligibleTrustees: EligibleTrustee[];
  expiresInSeconds: number;
  timelockSeconds: number;
}

export interface ConsortiumGovernanceReadiness {
  available: boolean;
  activeTrusteeCount: number;
  requiredTrusteeCount: number;
  activationThreshold: number;
  deactivationThreshold: number;
  reason: "ready" | "policy_missing" | "trustee_quorum_incomplete" | "invalid_policy" | "unsupported_crypto_policy" | "storage_unavailable";
}

/**
 * Reports whether persisted governance is ready to enforce. A successful query
 * against empty tables is distinct from a missing migration or unavailable DB.
 */
export async function getConsortiumGovernanceReadiness(
  database: GovernanceDatabase,
  consortiumId: string,
  now = new Date(),
): Promise<ConsortiumGovernanceReadiness> {
  if (!consortiumId.trim()) {
    return {
      available: false,
      activeTrusteeCount: 0,
      requiredTrusteeCount: 0,
      activationThreshold: 0,
      deactivationThreshold: 0,
      reason: "policy_missing",
    };
  }

  try {
    const [policy, trustees, orderStoreProbe, quorumStoreProbe] = await Promise.all([
      database.consortiumPolicy.findUnique({ where: { consortiumId } }),
      database.consortiumTrustee.findMany({
        where: {
          consortiumId,
          status: "ACTIVE",
          expiresAt: { gt: BigInt(Math.floor(now.getTime() / 1000)) },
        },
        select: { did: true, publicKeyHex: true },
      }),
      database.agentKillSwitchOrder.findFirst({ select: { orderId: true } }),
      database.agentGovernanceQuorumProposal.findFirst({ select: { proposalId: true } }),
    ]);
    const activeTrusteeCount = new Set(trustees
      .filter((trustee) => /^[a-f0-9]{64}$/.test(trustee.publicKeyHex.toLowerCase()) && !/^0+$/.test(trustee.publicKeyHex))
      .map((trustee) => fingerprintPublicKey(trustee.publicKeyHex))).size;
    if (!policy) {
      return {
        available: false,
        activeTrusteeCount,
        requiredTrusteeCount: 0,
        activationThreshold: 0,
        deactivationThreshold: 0,
        reason: "policy_missing",
      };
    }

    const validPolicy = Number.isInteger(policy.totalTrustees) && policy.totalTrustees >= 1 &&
      Number.isInteger(policy.activationThreshold) && policy.activationThreshold >= 1 && policy.activationThreshold <= policy.totalTrustees &&
      Number.isInteger(policy.deactivationThreshold) && policy.deactivationThreshold >= 1 && policy.deactivationThreshold <= policy.totalTrustees;
    if (!validPolicy) {
      return {
        available: false,
        activeTrusteeCount,
        requiredTrusteeCount: policy.totalTrustees,
        activationThreshold: policy.activationThreshold,
        deactivationThreshold: policy.deactivationThreshold,
        reason: "invalid_policy",
      };
    }

    if (
      policy.requireHardwareSigners ||
      policy.requireQuantumResistance ||
      (policy.quantumPosture ?? "CLASSICAL") !== "CLASSICAL"
    ) {
      return {
        available: false,
        activeTrusteeCount,
        requiredTrusteeCount: policy.totalTrustees,
        activationThreshold: policy.activationThreshold,
        deactivationThreshold: policy.deactivationThreshold,
        reason: "unsupported_crypto_policy",
      };
    }

    const storesReady = orderStoreProbe !== undefined && quorumStoreProbe !== undefined;
    const enoughTrustees = activeTrusteeCount >= policy.totalTrustees &&
      activeTrusteeCount >= policy.activationThreshold && activeTrusteeCount >= policy.deactivationThreshold;
    const available = storesReady && enoughTrustees;
    return {
      available,
      activeTrusteeCount,
      requiredTrusteeCount: policy.totalTrustees,
      activationThreshold: policy.activationThreshold,
      deactivationThreshold: policy.deactivationThreshold,
      reason: available ? "ready" : storesReady ? "trustee_quorum_incomplete" : "storage_unavailable",
    };
  } catch {
    return {
      available: false,
      activeTrusteeCount: 0,
      requiredTrusteeCount: 0,
      activationThreshold: 0,
      deactivationThreshold: 0,
      reason: "storage_unavailable",
    };
  }
}

export async function loadTrusteeSnapshot(
  database: GovernanceDatabase,
  consortiumId: string,
  kind: GovernanceQuorumKind,
  now = new Date(),
): Promise<TrusteeSnapshot> {
  const policy = await database.consortiumPolicy.findUnique({ where: { consortiumId } });
  if (!policy) {
    throw new GovernanceStoreError(
      "CONSORTIUM_POLICY_NOT_FOUND",
      409,
      "Configure a persisted consortium policy before creating a quorum decision.",
    );
  }

  if (policy.requireHardwareSigners) {
    throw new GovernanceStoreError(
      "TRUSTEE_HARDWARE_ATTESTATION_UNAVAILABLE",
      409,
      "This consortium requires hardware-backed trustee keys, but the active verifier supports Ed25519 possession proof only. No quorum proposal was created.",
    );
  }
  if (policy.requireQuantumResistance || (policy.quantumPosture ?? "CLASSICAL") !== "CLASSICAL") {
    throw new GovernanceStoreError(
      "TRUSTEE_PQC_VERIFICATION_UNAVAILABLE",
      409,
      "This consortium requires hybrid or post-quantum trustee signatures, but this governance verifier currently supports Ed25519 only. No quorum proposal was created.",
    );
  }

  const activeTrustees = await database.consortiumTrustee.findMany({
    where: {
      consortiumId,
      status: "ACTIVE",
      expiresAt: { gt: BigInt(Math.floor(now.getTime() / 1000)) },
    },
    select: { did: true, publicKeyHex: true, expiresAt: true },
    orderBy: [{ enrolledAt: "asc" }, { did: "asc" }],
  });

  const totalTrustees = policy.totalTrustees;
  const eligibleTrustees = activeTrustees.slice(0, totalTrustees).map((trustee) => ({
    did: trustee.did,
    publicKeyHex: trustee.publicKeyHex.toLowerCase(),
    expiresAt: Number(trustee.expiresAt),
  }));
  const threshold = kind === "deactivation"
    ? policy.deactivationThreshold
    : policy.activationThreshold;
  const expiresInSeconds = kind === "deactivation"
    ? policy.deactivationWindowSeconds
    : policy.activationWindowSeconds;

  if (
    !Number.isInteger(totalTrustees) || totalTrustees < 1 ||
    !Number.isInteger(threshold) || threshold < 1 || threshold > totalTrustees ||
    eligibleTrustees.length !== totalTrustees
  ) {
    throw new GovernanceStoreError(
      "TRUSTEE_QUORUM_UNAVAILABLE",
      409,
      `The persisted policy requires ${threshold} of ${totalTrustees} trustees, but only ${eligibleTrustees.length} active, verified trustees are available.`,
    );
  }

  for (const trustee of eligibleTrustees) {
    if (!/^[a-f0-9]{64}$/.test(trustee.publicKeyHex) || /^0+$/.test(trustee.publicKeyHex)) {
      throw new GovernanceStoreError(
        "TRUSTEE_KEY_INVALID",
        409,
        `Trustee ${trustee.did} has an invalid Ed25519 public key and cannot join this quorum.`,
      );
    }
  }

  const distinctRegisteredKeys = new Set(eligibleTrustees.map((trustee) => fingerprintPublicKey(trustee.publicKeyHex)));
  if (distinctRegisteredKeys.size !== eligibleTrustees.length) {
    throw new GovernanceStoreError(
      "TRUSTEE_KEY_DUPLICATE",
      409,
      "The active trustee set contains duplicate public keys; each quorum seat must have a distinct registered key.",
    );
  }

  return {
    threshold,
    totalTrustees,
    eligibleTrustees,
    expiresInSeconds,
    timelockSeconds: policy.deactivationTimelockSeconds,
  };
}

export async function loadActiveTrustee(
  database: GovernanceDatabase,
  consortiumId: string,
  did: string,
  now = new Date(),
): Promise<EligibleTrustee | null> {
  const trustee = await database.consortiumTrustee.findUnique({
    where: { consortiumId_did: { consortiumId, did } },
    select: { did: true, publicKeyHex: true, expiresAt: true, status: true },
  });
  if (
    !trustee || trustee.status !== "ACTIVE" ||
    Number(trustee.expiresAt) <= Math.floor(now.getTime() / 1000)
  ) {
    return null;
  }
  return {
    did: trustee.did,
    publicKeyHex: trustee.publicKeyHex.toLowerCase(),
    expiresAt: Number(trustee.expiresAt),
  };
}

export function parseEligibleTrusteeDids(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((did): did is string => typeof did === "string" && did.length > 0);
}

export function fingerprintPublicKey(publicKeyHex: string): string {
  return createHash("sha256").update(publicKeyHex.toLowerCase(), "utf8").digest("hex");
}

export async function verifyRegisteredTrusteeSignature(params: {
  database: GovernanceDatabase;
  consortiumId: string;
  eligibleTrusteeDids: string[];
  trusteeDid: string;
  signatureHex: string;
  payload: string;
  now?: Date;
  registeredTrustee?: EligibleTrustee | null;
}): Promise<{ publicKeyFingerprint: string }> {
  if (!/^[a-f0-9]{128}$/i.test(params.signatureHex)) {
    throw new GovernanceStoreError(
      "TRUSTEE_SIGNATURE_FORMAT_INVALID",
      400,
      "Provide a 64-byte Ed25519 signature encoded as 128 hexadecimal characters.",
    );
  }
  if (!params.eligibleTrusteeDids.includes(params.trusteeDid)) {
    throw new GovernanceStoreError(
      "TRUSTEE_NOT_ELIGIBLE",
      403,
      "This trustee was not part of the signer set captured when the proposal was created.",
    );
  }

  const trustee = params.registeredTrustee === undefined
    ? await loadActiveTrustee(params.database, params.consortiumId, params.trusteeDid, params.now)
    : params.registeredTrustee;
  const now = params.now ?? new Date();
  if (
    !trustee ||
    trustee.did !== params.trusteeDid ||
    Number(trustee.expiresAt) <= Math.floor(now.getTime() / 1000)
  ) {
    throw new GovernanceStoreError(
      "TRUSTEE_NOT_ACTIVE",
      403,
      "The trustee is not currently active or its enrollment has expired.",
    );
  }
  if (!/^[a-f0-9]{64}$/.test(trustee.publicKeyHex) || /^0+$/.test(trustee.publicKeyHex)) {
    throw new GovernanceStoreError(
      "TRUSTEE_KEY_INVALID",
      409,
      "The registered trustee key is not a valid Ed25519 public key.",
    );
  }

  const valid = await verifySignature(params.payload, params.signatureHex, trustee.publicKeyHex);
  if (!valid) {
    throw new GovernanceStoreError(
      "TRUSTEE_SIGNATURE_INVALID",
      403,
      "The signature does not match this proposal and the trustee's registered public key.",
    );
  }
  return { publicKeyFingerprint: fingerprintPublicKey(trustee.publicKeyHex) };
}

export function countEligibleCurrentVotes<T extends {
  trusteeDid: string;
  publicKeyFingerprint: string;
}>(params: {
  votes: T[];
  currentlyActiveTrustees: EligibleTrustee[];
  eligibleTrusteeDids: string[];
}): number {
  const currentFingerprints = new Map(
    params.currentlyActiveTrustees.map((trustee) => [trustee.did, fingerprintPublicKey(trustee.publicKeyHex)]),
  );
  const countedKeys = new Set<string>();
  for (const vote of params.votes) {
    if (!params.eligibleTrusteeDids.includes(vote.trusteeDid)) continue;
    const currentFingerprint = currentFingerprints.get(vote.trusteeDid);
    if (currentFingerprint !== vote.publicKeyFingerprint) continue;
    countedKeys.add(currentFingerprint);
  }
  return countedKeys.size;
}
