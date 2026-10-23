/**
 * Cryptographic Emergency Circuit-Breaker ("Kill Switch" Protocol) — Phase 9
 *
 * Provides sub-50ms global execution freeze for active incident response.
 * Allows security directors with cryptographic emergency keys to freeze:
 *   1. Specific critical capabilities (e.g., `financial.*`, `cloud.deploy`)
 *   2. Compromised agent IDs
 *   3. Specific tenant organizations
 *
 * Decision Revisit: Symmetric Multi-Tenant Consortium 2-of-3 Multi-Signature Consensus
 *   - Activation: Tenant-wide (TENANT) and Consortium-wide (GLOBAL) emergency freeze operations
 *     mandate an emergency 2-of-3 multi-signature consensus across authorized governance
 *     trustees to protect against single-operator account compromise.
 *   - Deactivation (Asymmetric Threshold Revisit): Deactivating an active consortium/tenant freeze
 *     also mandates a symmetric 2-of-3 multi-signature consensus (or cryptographic timelock)
 *     to prevent an adversary who compromises an administrator account from unilaterally
 *     lifting an emergency quarantine.
 *
 * Evaluated as the first check before any capability decision or tool call.
 */

import { getOrCreateSigningKey, sha256, verifySignature } from "./crypto";
import { resolveTrusteeDID, type TrusteeDocument } from "./trustee-directory";
import { ledgerEventBroker } from "./ledger-stream";
import { getActivationQuorum, getDeactivationQuorum } from "./consortium-registry";
import { inngest } from "../inngest/client";
import {
  verifyTrusteeSignatureProof,
  type TrusteeSignatureProof,
  type SignerType,
} from "./hardware-signer";
import { offloadLargeSignatureProof } from "./cas-storage";

export interface KillSwitchSignature {
  trusteeId: string;
  signature: string;
  timestamp: number;
  /** Internal deduplication key; derived from the registered public key. */
  registeredKeyFingerprint?: string;
  signerType?: SignerType;
  userPresent?: boolean;
  userVerified?: boolean;
  hardwareBacked?: boolean;
  quantumSafe?: boolean;
  pqcAlgorithm?: string;
  casUri?: string;
  casDigest?: string;
  casByteSize?: number;
}

export interface KillSwitchDeactivationProposal {
  proposalId: string;
  orderId: string;
  reason: string;
  initiatedBy: string;
  createdAt: number;
  expiresAt: number;
  threshold: number; // M signatures required to lift freeze (default 2)
  totalTrustees: number; // N trustees in pool (default 3)
  signatures: KillSwitchSignature[];
  status: "PENDING_CONSENSUS" | "APPROVED" | "REJECTED" | "EXPIRED";
  timelockExpiry?: number;
  requireQuantumResistance?: boolean;
  pqcSunsetEpoch?: number;
}

export interface KillSwitchOrder {
  orderId: string;
  scope: "GLOBAL" | "CAPABILITY" | "AGENT" | "TENANT";
  target: string; // e.g. "financial.*", "agent_123", "org_456", or "*"
  reason: string;
  activatedAt: number;
  activatedBy: string;
  /** Present only for a narrow single-key order; consensus orders start unsigned. */
  signature?: string;
  active: boolean;

  // Decentralized Multi-Signature Consensus Properties
  status?: "PENDING_CONSENSUS" | "ACTIVE" | "DEACTIVATED" | "REJECTED" | "EXPIRED";
  consensusRequired?: boolean;
  threshold?: number;       // M signatures required (default 2 for TENANT / GLOBAL consortium)
  totalTrustees?: number;   // N trustees in pool (default 3)
  signatures?: KillSwitchSignature[];
  expiresAt?: number;
  tenantId?: string;
  consortiumId?: string;
  requireHardwareSigners?: boolean;
  requireQuantumResistance?: boolean;
  quantumPosture?: "CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT";
  pqcSunsetEpoch?: number;

  // Deactivation Consensus & Timelock
  deactivationProposal?: KillSwitchDeactivationProposal;
  deactivationTimelockSeconds?: number;
}

export interface ConsensusVoteResult {
  orderId: string;
  approved: boolean;
  validSignatureCount: number;
  requiredSignatures: number;
  remainingNeeded: number;
  status: "PENDING_CONSENSUS" | "ACTIVE" | "REJECTED";
  order: KillSwitchOrder;
}

export interface DeactivationConsensusResult {
  proposalId: string;
  orderId: string;
  approved: boolean;
  validSignatureCount: number;
  requiredSignatures: number;
  remainingNeeded: number;
  status: "PENDING_CONSENSUS" | "APPROVED" | "REJECTED";
  order: KillSwitchOrder;
}

// Development-only prototype state. These library helpers do not survive
// restarts or propagate across serverless instances. Production API routes use
// durable-kill-switch-store and do not consult this process-local Map.
const activeOrders = new Map<string, KillSwitchOrder>();

async function fingerprintRegisteredKey(publicKeyHex: string): Promise<string> {
  return sha256(publicKeyHex.toLowerCase());
}

function normalizeRegisteredTrusteeProof(
  proofInput: string | TrusteeSignatureProof,
  trustee: TrusteeDocument,
): string | TrusteeSignatureProof {
  let proof: unknown = proofInput;
  if (typeof proofInput === "string" && proofInput.trim().startsWith("{")) {
    try {
      proof = JSON.parse(proofInput);
    } catch {
      return proofInput;
    }
  }

  if (typeof proof === "string") {
    if ((trustee.signerType ?? "ED25519_RAW") !== "ED25519_RAW") {
      throw new Error("A raw Ed25519 signature cannot vote for a trustee registered with a different signer type.");
    }
    return proof;
  }
  if (!proof || typeof proof !== "object" || !("signerType" in proof)) {
    throw new Error("Trustee proof format is invalid.");
  }

  const structuredProof = proof as TrusteeSignatureProof;
  const registeredSignerType = trustee.signerType ?? "ED25519_RAW";
  if (structuredProof.signerType !== registeredSignerType) {
    throw new Error("The submitted signer type does not match the active trustee's registered signer type.");
  }

  const registeredKey = trustee.publicKeyHex.toLowerCase();
  switch (structuredProof.signerType) {
    case "ED25519_RAW":
    case "WEBAUTHN_FIDO2":
      if (typeof structuredProof.publicKeyHex !== "string" ||
          structuredProof.publicKeyHex.toLowerCase() !== registeredKey) {
        throw new Error("The signature proof key does not match the active trustee's registered key.");
      }
      return { ...structuredProof, publicKeyHex: registeredKey };
    case "CLOUD_HSM":
      if (typeof structuredProof.publicKeyHex !== "string" ||
          structuredProof.publicKeyHex.toLowerCase() !== registeredKey ||
          !trustee.hsmKeyArn || structuredProof.hsm?.keyArn !== trustee.hsmKeyArn) {
        throw new Error("The cloud signer proof does not match the trustee's registered key and HSM identifier.");
      }
      return { ...structuredProof, publicKeyHex: registeredKey };
    case "PQC_MLDSA":
      if (!trustee.pqcPublicKeyHex ||
          typeof structuredProof.pqc?.publicKeyHex !== "string" ||
          structuredProof.pqc.publicKeyHex.toLowerCase() !== trustee.pqcPublicKeyHex.toLowerCase()) {
        throw new Error("The ML-DSA proof key does not match the trustee's registered post-quantum key.");
      }
      return structuredProof;
    case "HYBRID_COMPOSITE":
      if (!trustee.pqcPublicKeyHex ||
          typeof structuredProof.pqc?.classicalPublicKeyHex !== "string" ||
          structuredProof.pqc.classicalPublicKeyHex.toLowerCase() !== registeredKey ||
          typeof structuredProof.pqc.pqcPublicKeyHex !== "string" ||
          structuredProof.pqc.pqcPublicKeyHex.toLowerCase() !== trustee.pqcPublicKeyHex.toLowerCase()) {
        throw new Error("The hybrid proof keys do not match the trustee's registered classical and post-quantum keys.");
      }
      return structuredProof;
    case "PKCS11":
      throw new Error("PKCS#11 trustee verification is not implemented by this runtime.");
    default: {
      const exhaustive: never = structuredProof.signerType;
      throw new Error(`Unsupported registered trustee signer type: ${exhaustive}`);
    }
  }
}

/**
 * Serializes the canonical kill switch activation payload that trustees sign.
 */
export function serializeKillSwitchPayload(order: {
  orderId: string;
  scope: string;
  target: string;
  reason: string;
  createdAt: number;
}): string {
  return `kill-switch:${order.orderId}:${order.scope}:${order.target}:${order.reason}:${order.createdAt}`;
}

/**
 * Serializes the canonical kill switch deactivation payload that trustees sign.
 */
export function serializeDeactivationPayload(params: {
  proposalId: string;
  orderId: string;
  reason: string;
  createdAt: number;
}): string {
  return `kill-switch-deactivate:${params.proposalId}:${params.orderId}:${params.reason}:${params.createdAt}`;
}

/**
 * Determines whether consensus is mandated for a kill switch order.
 * Tenant-wide (TENANT) and Consortium-wide (GLOBAL) emergency freeze operations
 * mandate a 2-of-3 multi-signature consensus to protect against single-operator compromise.
 */
export function isConsensusRequiredForOrder(params: {
  scope: KillSwitchOrder["scope"];
  consensusRequired?: boolean;
}): boolean {
  if (params.scope === "TENANT" || params.scope === "GLOBAL") {
    return true;
  }
  return params.consensusRequired ?? false;
}

/**
 * Checks the process-local prototype state. This is not a production control.
 * Orders in PENDING_CONSENSUS do NOT block.
 */
export function isKillSwitchActive(params: {
  capability: string;
  agentId?: string;
  tenantId?: string;
}): { blocked: boolean; matchingOrder?: KillSwitchOrder } {
  const { capability, agentId, tenantId } = params;

  for (const order of activeOrders.values()) {
    // Only ACTIVE orders that have reached threshold consensus block operations
    if (!order.active || order.status === "PENDING_CONSENSUS" || order.status === "DEACTIVATED" || order.status === "EXPIRED") {
      continue;
    }

    // 1. Global freeze
    if (order.scope === "GLOBAL" && order.target === "*") {
      return { blocked: true, matchingOrder: order };
    }

    // 2. Capability freeze
    if (order.scope === "CAPABILITY") {
      if (order.target === capability || (order.target.endsWith(".*") && capability.startsWith(order.target.slice(0, -2)))) {
        return { blocked: true, matchingOrder: order };
      }
    }

    // 3. Agent freeze
    if (order.scope === "AGENT" && agentId && order.target === agentId) {
      return { blocked: true, matchingOrder: order };
    }

    // 4. Tenant freeze
    if (order.scope === "TENANT" && tenantId && order.target === tenantId) {
      return { blocked: true, matchingOrder: order };
    }
  }

  return { blocked: false };
}

/**
 * Proposes a decentralized kill switch order requiring 2-of-3 multi-signature consensus.
 */
export async function proposeKillSwitchConsensus(params: {
  scope: KillSwitchOrder["scope"];
  target: string;
  reason: string;
  initiatedBy: string;
  tenantId?: string;
  consortiumId?: string;
  expiresInSeconds?: number;
}): Promise<KillSwitchOrder> {
  const timestamp = Date.now();
  const orderId = `kill_${params.scope.toLowerCase()}_${timestamp}`;
  const tenantId = params.tenantId ?? (params.scope === "TENANT" ? params.target : undefined);
  const consortiumId = params.consortiumId ?? tenantId ?? "__global__";

  // The registry is the quorum source of truth; proposal callers cannot lower it.
  const quorum = getActivationQuorum(consortiumId);
  const threshold = quorum.threshold;
  const totalTrustees = quorum.totalTrustees;
  const expiresAt = timestamp + (params.expiresInSeconds ?? quorum.expiresInSeconds) * 1000;

  const order: KillSwitchOrder = {
    orderId,
    scope: params.scope,
    target: params.target,
    reason: params.reason,
    activatedAt: timestamp,
    activatedBy: params.initiatedBy,
    active: false,
    status: "PENDING_CONSENSUS",
    consensusRequired: true,
    threshold,
    totalTrustees,
    // Only submitKillSwitchConsensusVote adds a signature after verifying a
    // unique, active trustee against the key registered for this consortium.
    signatures: [],
    expiresAt,
    tenantId,
    consortiumId,
    requireHardwareSigners: quorum.requireHardwareSigners,
    requireQuantumResistance: quorum.requireQuantumResistance,
    quantumPosture: quorum.quantumPosture,
    pqcSunsetEpoch: quorum.pqcSunsetEpoch,
  };

  activeOrders.set(orderId, order);

  ledgerEventBroker.publish("DECISION_RECORDED", {
    action: "KILL_SWITCH_PROPOSED",
    orderId,
    scope: params.scope,
    target: params.target,
    initiatedBy: params.initiatedBy,
    status: order.status,
    threshold,
  });

  // Emit Inngest event to trigger trustee email notifications
  try {
    await inngest.send({
      name: "kill-switch/consensus.pending",
      data: {
        proposalType: "ACTIVATION",
        orderId,
        scope: params.scope,
        target: params.target,
        reason: params.reason,
        initiatedBy: params.initiatedBy,
        threshold,
        totalTrustees,
        currentSignatureCount: order.signatures?.length ?? 0,
        expiresAt,
        tenantId: params.tenantId,
        consortiumId: params.consortiumId,
      },
    });
  } catch (err) {
    // Non-fatal: notification failure must never block the security operation itself
    console.error("[KillSwitch] Failed to emit consensus.pending notification event:", err);
  }

  return order;
}

/**
 * Submits an authorized trustee's cryptographic vote to a pending kill-switch consensus order.
 * Transitions order to ACTIVE when threshold M (default 2) is reached.
 */
export async function submitKillSwitchConsensusVote(params: {
  orderId: string;
  trusteeId: string;
  signature: string | TrusteeSignatureProof;
  publicKey?: string;
  signatureProof?: TrusteeSignatureProof;
}): Promise<ConsensusVoteResult> {
  const order = activeOrders.get(params.orderId);
  if (!order) {
    throw new Error(`Kill switch order not found: ${params.orderId}`);
  }

  if (order.status !== "PENDING_CONSENSUS") {
    throw new Error(`Kill switch order is not pending consensus (current status: ${order.status})`);
  }

  const now = Date.now();
  if (order.expiresAt && order.expiresAt < now) {
    order.status = "EXPIRED";
    order.active = false;
    return {
      orderId: order.orderId,
      approved: false,
      validSignatureCount: order.signatures?.length ?? 0,
      requiredSignatures: order.threshold ?? 2,
      remainingNeeded: order.threshold ?? 2,
      status: "REJECTED",
      order,
    };
  }

  // Prevent duplicate voting by the same trustee
  order.signatures = order.signatures || [];
  if (order.signatures.some((s) => s.trusteeId === params.trusteeId)) {
    throw new Error(`Trustee ${params.trusteeId} has already signed this kill switch order`);
  }

  // Verify signature against canonical payload
  const payload = serializeKillSwitchPayload({
    orderId: order.orderId,
    scope: order.scope,
    target: order.target,
    reason: order.reason,
    createdAt: order.activatedAt,
  });

  const trusteeDoc = await resolveTrusteeDID(params.trusteeId, order.consortiumId ?? order.tenantId);
  if (!trusteeDoc) {
    throw new Error("An active trustee with a registered key is required to vote on this order.");
  }
  const resolvedPubKey = trusteeDoc.publicKeyHex;
  if (params.publicKey && params.publicKey.toLowerCase() !== resolvedPubKey.toLowerCase()) {
    throw new Error("Caller-supplied trustee public keys are not authoritative; use the registered key.");
  }
  const registeredKeyFingerprint = await fingerprintRegisteredKey(resolvedPubKey);
  if (order.signatures.some((signature) => signature.registeredKeyFingerprint === registeredKeyFingerprint)) {
    throw new Error("A trustee with this registered public key has already voted on this kill switch order.");
  }

  const proofInput = normalizeRegisteredTrusteeProof(params.signatureProof ?? params.signature, trusteeDoc);
  const verification = await verifyTrusteeSignatureProof({
    canonicalPayload: payload,
    signature: proofInput,
    publicKeyHex: resolvedPubKey,
    trusteeDoc,
    requireHardwareSigners: order.requireHardwareSigners,
    requireQuantumResistance: order.requireQuantumResistance,
    pqcSunsetEpoch: order.pqcSunsetEpoch,
  });

  if (!verification.valid) {
    throw new Error(
      `Cryptographic signature verification failed for trustee ${params.trusteeId}: ${verification.reason ?? "Invalid signature"}`
    );
  }

  const offloadResult = await offloadLargeSignatureProof(proofInput, 512);

  order.signatures.push({
    trusteeId: params.trusteeId,
    signature: offloadResult.serializedSignature,
    timestamp: now,
    registeredKeyFingerprint,
    signerType: verification.signerType,
    userPresent: verification.userPresent,
    userVerified: verification.userVerified,
    hardwareBacked: verification.hardwareBacked,
    quantumSafe: verification.quantumSafe,
    pqcAlgorithm: verification.pqcAlgorithm,
    casUri: offloadResult.casUri,
    casDigest: offloadResult.casDigest,
    casByteSize: offloadResult.byteSize,
  });

  const threshold = order.threshold ?? 2;
  const isApproved = order.signatures.length >= threshold;

  if (isApproved) {
    order.status = "ACTIVE";
    order.active = true;
    order.activatedAt = now;

    ledgerEventBroker.publish("DECISION_RECORDED", {
      action: "KILL_SWITCH_ACTIVATED",
      orderId: order.orderId,
      scope: order.scope,
      target: order.target,
      signatures: order.signatures.map((s) => s.trusteeId),
    });
  }

  return {
    orderId: order.orderId,
    approved: isApproved,
    validSignatureCount: order.signatures.length,
    requiredSignatures: threshold,
    remainingNeeded: Math.max(0, threshold - order.signatures.length),
    status: isApproved ? "ACTIVE" : "PENDING_CONSENSUS",
    order,
  };
}

/**
 * Activates an emergency kill switch order.
 * If the scope mandates consensus (e.g. TENANT or GLOBAL) and insufficient signatures are provided,
 * the order enters PENDING_CONSENSUS and will NOT block operations until a 2-of-3 multi-sig threshold is achieved.
 */
export async function activateKillSwitch(params: {
  scope: KillSwitchOrder["scope"];
  target: string;
  reason: string;
  activatedBy: string;
  consensusRequired?: boolean;
  signatures?: KillSwitchSignature[];
  tenantId?: string;
  consortiumId?: string;
  deactivationTimelockSeconds?: number;
}): Promise<KillSwitchOrder> {
  const requiresConsensus = isConsensusRequiredForOrder({
    scope: params.scope,
    consensusRequired: params.consensusRequired,
  });

  const timestamp = Date.now();
  const orderId = `kill_${params.scope.toLowerCase()}_${timestamp}`;

  if (requiresConsensus) {
    if (params.signatures?.length) {
      throw new Error("Caller-supplied signatures cannot activate a consensus kill switch; submit verified registered-trustee votes.");
    }

    // Consensus orders always start pending. The initiator creates the
    // proposal but is not counted as a trustee vote without a verified key.
    return await proposeKillSwitchConsensus({
      scope: params.scope,
      target: params.target,
      reason: params.reason,
      initiatedBy: params.activatedBy,
      tenantId: params.tenantId || (params.scope === "TENANT" ? params.target : undefined),
      consortiumId: params.consortiumId,
    });
  }

  // Fast-path single-key emergency freeze for narrow scopes (AGENT, single CAPABILITY)
  const signingKey = await getOrCreateSigningKey();
  const serialized = `${orderId}:${params.scope}:${params.target}:${params.reason}:${timestamp}`;
  const signature = await sha256(serialized + signingKey.keyId);

  const order: KillSwitchOrder = {
    orderId,
    scope: params.scope,
    target: params.target,
    reason: params.reason,
    activatedAt: timestamp,
    activatedBy: params.activatedBy,
    signature,
    active: true,
    status: "ACTIVE",
    consensusRequired: false,
    threshold: 1,
    totalTrustees: 1,
    signatures: [{ trusteeId: params.activatedBy, signature, timestamp }],
    tenantId: params.tenantId,
    consortiumId: params.consortiumId,
    deactivationTimelockSeconds: params.deactivationTimelockSeconds,
  };

  activeOrders.set(orderId, order);

  ledgerEventBroker.publish("DECISION_RECORDED", {
    action: "KILL_SWITCH_ACTIVATED",
    orderId,
    scope: params.scope,
    target: params.target,
    singleKey: params.activatedBy,
  });

  return order;
}

/**
 * Proposes deactivation of a live consensus-governed kill switch order.
 * The order remains ACTIVE and continues blocking execution until 2-of-3 consensus is achieved.
 */
export async function proposeKillSwitchDeactivation(params: {
  orderId: string;
  reason: string;
  initiatedBy: string;
  expiresInSeconds?: number;
}): Promise<KillSwitchDeactivationProposal> {
  const order = activeOrders.get(params.orderId);
  if (!order) {
    throw new Error(`Kill switch order not found: ${params.orderId}`);
  }

  if (!order.active || order.status !== "ACTIVE") {
    throw new Error(`Kill switch order is not currently active`);
  }

  const timestamp = Date.now();
  const proposalId = `deact_${params.orderId}_${timestamp}`;

  // Use the consortium registry's deactivation quorum for this order's tenant/consortium
  const deactQuorum = getDeactivationQuorum(order.consortiumId ?? order.tenantId);
  const threshold = deactQuorum.threshold;
  const totalTrustees = deactQuorum.totalTrustees;
  const expiresAt = timestamp + (params.expiresInSeconds ?? deactQuorum.expiresInSeconds) * 1000;

  const proposal: KillSwitchDeactivationProposal = {
    proposalId,
    orderId: params.orderId,
    reason: params.reason,
    initiatedBy: params.initiatedBy,
    createdAt: timestamp,
    expiresAt,
    threshold,
    totalTrustees,
    // A request to lift a freeze is not a trustee vote. Only verified votes
    // submitted through submitDeactivationConsensusVote count toward quorum.
    signatures: [],
    status: "PENDING_CONSENSUS",
    timelockExpiry: order.deactivationTimelockSeconds
      ? timestamp + order.deactivationTimelockSeconds * 1000
      : undefined,
    requireQuantumResistance: deactQuorum.requireQuantumResistance,
    pqcSunsetEpoch: deactQuorum.pqcSunsetEpoch,
  };

  order.deactivationProposal = proposal;

  ledgerEventBroker.publish("DECISION_RECORDED", {
    action: "KILL_SWITCH_DEACTIVATION_PROPOSED",
    orderId: order.orderId,
    proposalId,
    reason: params.reason,
    initiatedBy: params.initiatedBy,
  });

  // Emit Inngest event so trustees are alerted to vote on the deactivation
  try {
    await inngest.send({
      name: "kill-switch/consensus.pending",
      data: {
        proposalType: "DEACTIVATION",
        orderId: order.orderId,
        proposalId,
        scope: order.scope,
        target: order.target,
        reason: params.reason,
        initiatedBy: params.initiatedBy,
        threshold,
        totalTrustees,
        currentSignatureCount: 0,
        expiresAt,
        tenantId: order.tenantId,
        consortiumId: order.consortiumId,
      },
    });
  } catch (err) {
    console.error("[KillSwitch] Failed to emit deactivation consensus.pending notification:", err);
  }

  return proposal;
}

/**
 * Submits an authorized trustee's cryptographic vote to approve a kill-switch deactivation proposal.
 * When threshold M (default 2) is reached, the freeze is officially lifted (order.active = false).
 */
export async function submitDeactivationConsensusVote(params: {
  orderId: string;
  trusteeId: string;
  signature: string | TrusteeSignatureProof;
  publicKey?: string;
  signatureProof?: TrusteeSignatureProof;
}): Promise<DeactivationConsensusResult> {
  const order = activeOrders.get(params.orderId);
  if (!order) {
    throw new Error(`Kill switch order not found: ${params.orderId}`);
  }

  const proposal = order.deactivationProposal;
  if (!proposal || proposal.status !== "PENDING_CONSENSUS") {
    throw new Error(`No active deactivation proposal pending consensus for order: ${params.orderId}`);
  }

  const now = Date.now();
  if (proposal.expiresAt < now) {
    proposal.status = "EXPIRED";
    return {
      proposalId: proposal.proposalId,
      orderId: order.orderId,
      approved: false,
      validSignatureCount: proposal.signatures.length,
      requiredSignatures: proposal.threshold,
      remainingNeeded: proposal.threshold,
      status: "REJECTED",
      order,
    };
  }

  // Prevent duplicate voting by the same trustee
  if (proposal.signatures.some((s) => s.trusteeId === params.trusteeId)) {
    throw new Error(`Trustee ${params.trusteeId} has already voted on this deactivation proposal`);
  }

  // Verify signature against canonical deactivation payload
  const payload = serializeDeactivationPayload({
    proposalId: proposal.proposalId,
    orderId: order.orderId,
    reason: proposal.reason,
    createdAt: proposal.createdAt,
  });

  const trusteeDoc = await resolveTrusteeDID(params.trusteeId, order.consortiumId ?? order.tenantId);
  if (!trusteeDoc) {
    throw new Error("An active trustee with a registered key is required to vote on this proposal.");
  }
  const resolvedPubKey = trusteeDoc.publicKeyHex;
  if (params.publicKey && params.publicKey.toLowerCase() !== resolvedPubKey.toLowerCase()) {
    throw new Error("Caller-supplied trustee public keys are not authoritative; use the registered key.");
  }
  const registeredKeyFingerprint = await fingerprintRegisteredKey(resolvedPubKey);
  if (proposal.signatures.some((signature) => signature.registeredKeyFingerprint === registeredKeyFingerprint)) {
    throw new Error("A trustee with this registered public key has already voted on this deactivation proposal.");
  }

  const proofInput = normalizeRegisteredTrusteeProof(params.signatureProof ?? params.signature, trusteeDoc);
  const verification = await verifyTrusteeSignatureProof({
    canonicalPayload: payload,
    signature: proofInput,
    publicKeyHex: resolvedPubKey,
    trusteeDoc,
    requireHardwareSigners: order.requireHardwareSigners,
    requireQuantumResistance: proposal.requireQuantumResistance ?? order.requireQuantumResistance,
    pqcSunsetEpoch: proposal.pqcSunsetEpoch ?? order.pqcSunsetEpoch,
  });

  if (!verification.valid) {
    throw new Error(
      `Cryptographic signature verification failed for deactivation trustee ${params.trusteeId}: ${verification.reason ?? "Invalid signature"}`
    );
  }

  const offloadResult = await offloadLargeSignatureProof(proofInput, 512);

  proposal.signatures.push({
    trusteeId: params.trusteeId,
    signature: offloadResult.serializedSignature,
    timestamp: now,
    registeredKeyFingerprint,
    signerType: verification.signerType,
    userPresent: verification.userPresent,
    userVerified: verification.userVerified,
    hardwareBacked: verification.hardwareBacked,
    quantumSafe: verification.quantumSafe,
    pqcAlgorithm: verification.pqcAlgorithm,
    casUri: offloadResult.casUri,
    casDigest: offloadResult.casDigest,
    casByteSize: offloadResult.byteSize,
  });

  const isApproved = proposal.signatures.length >= proposal.threshold;

  if (isApproved) {
    // Check timelock if configured
    if (proposal.timelockExpiry && proposal.timelockExpiry > now) {
      // Timelock pending, remains active until timelock expires
      return {
        proposalId: proposal.proposalId,
        orderId: order.orderId,
        approved: false,
        validSignatureCount: proposal.signatures.length,
        requiredSignatures: proposal.threshold,
        remainingNeeded: 0,
        status: "PENDING_CONSENSUS",
        order,
      };
    }

    proposal.status = "APPROVED";
    order.active = false;
    order.status = "DEACTIVATED";

    ledgerEventBroker.publish("DECISION_RECORDED", {
      action: "KILL_SWITCH_DEACTIVATED",
      orderId: order.orderId,
      proposalId: proposal.proposalId,
      signatures: proposal.signatures.map((s) => s.trusteeId),
    });
  }

  return {
    proposalId: proposal.proposalId,
    orderId: order.orderId,
    approved: isApproved,
    validSignatureCount: proposal.signatures.length,
    requiredSignatures: proposal.threshold,
    remainingNeeded: Math.max(0, proposal.threshold - proposal.signatures.length),
    status: isApproved ? "APPROVED" : "PENDING_CONSENSUS",
    order,
  };
}

/**
 * Lifts/deactivates an existing kill switch order.
 *
 * Decision Revisit Enforcement:
 * If the order was governed by consensus (`consensusRequired: true`, e.g. TENANT / GLOBAL / consortium),
 * deactivating it also requires 2-of-3 multi-signature consensus.
 * Calling without threshold signatures initiates a deactivation proposal in PENDING_CONSENSUS
 * and keeps the freeze ACTIVE to prevent a single compromised administrator key from lifting quarantine!
 */
export async function deactivateKillSwitch(
  orderId: string,
  params?: {
    deactivatedBy?: string;
    reason?: string;
    signatures?: KillSwitchSignature[];
  }
): Promise<{
  success: boolean;
  requiresConsensus: boolean;
  status: "DEACTIVATED" | "PENDING_CONSENSUS";
  proposal?: KillSwitchDeactivationProposal;
  order?: KillSwitchOrder;
}> {
  const order = activeOrders.get(orderId);
  if (!order) {
    return { success: false, requiresConsensus: false, status: "DEACTIVATED" };
  }

  // 1. Non-consensus narrow orders (single agent or local capability) can be deactivated directly
  if (!order.consensusRequired) {
    order.active = false;
    order.status = "DEACTIVATED";

    ledgerEventBroker.publish("DECISION_RECORDED", {
      action: "KILL_SWITCH_DEACTIVATED",
      orderId,
      singleKey: params?.deactivatedBy || "admin",
    });

    return { success: true, requiresConsensus: false, status: "DEACTIVATED", order };
  }

  // 2. Consensus-governed orders mandate 2-of-3 multi-signature consensus to lift
  if (params?.signatures?.length) {
    throw new Error("Caller-supplied signatures cannot deactivate a consensus kill switch; submit verified registered-trustee votes.");
  }

  // The order remains active and frozen until distinct registered trustees
  // submit cryptographically verified votes for this proposal.
  const proposal = await proposeKillSwitchDeactivation({
    orderId,
    reason: params?.reason || "Administrative request to lift emergency freeze",
    initiatedBy: params?.deactivatedBy || "admin",
  });

  return {
    success: false,
    requiresConsensus: true,
    status: "PENDING_CONSENSUS",
    proposal,
    order,
  };
}

/**
 * Lists all registered kill switch orders.
 */
export function listKillSwitchOrders(): KillSwitchOrder[] {
  return Array.from(activeOrders.values());
}

/**
 * Test helper to clear in-memory state.
 */
export function resetKillSwitchOrdersForTesting(): void {
  activeOrders.clear();
}
