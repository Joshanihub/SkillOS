import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  countEligibleCurrentVotes,
  GovernanceStoreError,
  loadTrusteeSnapshot,
  parseEligibleTrusteeDids,
  verifyRegisteredTrusteeSignature,
  type EligibleTrustee,
} from "./governance-store-shared";

const MAX_ACTIVE_ORDER_CANDIDATES = 1_000;
const MAX_KILL_SWITCH_REASON_LENGTH = 1_000;
const GOVERNANCE_TRANSACTION_MAX_WAIT_MS = 10_000;
const GOVERNANCE_TRANSACTION_TIMEOUT_MS = 15_000;
const GOVERNANCE_TRANSACTION_OPTIONS = {
  maxWait: GOVERNANCE_TRANSACTION_MAX_WAIT_MS,
  timeout: GOVERNANCE_TRANSACTION_TIMEOUT_MS,
} as const;

export type KillSwitchScope = "GLOBAL" | "CAPABILITY" | "AGENT" | "TENANT";

export interface CreateKillSwitchOrderInput {
  scope: KillSwitchScope;
  target: string;
  reason: string;
  initiatedBy: string;
  tenantId?: string;
  consortiumId?: string;
  consensusRequired?: boolean;
}

export interface KillSwitchOrderView {
  orderId: string;
  scope: KillSwitchScope;
  target: string;
  reason: string;
  initiatedBy: string;
  consortiumId: string | null;
  tenantId: string | null;
  status: string;
  active: boolean;
  consensusRequired: boolean;
  threshold: number;
  totalTrustees: number;
  eligibleTrusteeDids: string[];
  createdAt: string;
  proposalExpiresAt: string | null;
  activatedAt: string | null;
  deactivatedAt: string | null;
  signaturePayload: string;
  signatures: Array<{ trusteeDid: string; signature: string; timestamp: number }>;
  deactivationProposals: Array<{
    proposalId: string;
    reason: string;
    initiatedBy: string;
    status: string;
    threshold: number;
    totalTrustees: number;
    eligibleTrusteeDids: string[];
    expiresAt: string;
    timelockSeconds: number;
    approvedAt: string | null;
    createdAt: string;
    signaturePayload: string;
    signatures: Array<{ trusteeDid: string; signature: string; timestamp: number }>;
  }>;
}

function validateTarget(scope: KillSwitchScope, target: string, tenantId?: string): void {
  if (!target || target.length > 256 || /[\u0000-\u001f\u007f]/.test(target)) {
    throw new GovernanceStoreError("KILL_SWITCH_TARGET_INVALID", 400, "Target must contain 1–256 printable characters.");
  }
  if (scope === "GLOBAL" && target !== "*") {
    throw new GovernanceStoreError("KILL_SWITCH_TARGET_INVALID", 400, "A global freeze must use target '*'.");
  }
  if (scope === "TENANT" && (!tenantId || target !== tenantId)) {
    throw new GovernanceStoreError("KILL_SWITCH_TENANT_SCOPE_INVALID", 400, "Tenant freeze target must exactly match tenantId.");
  }
  if (scope === "CAPABILITY" && !/^[a-zA-Z0-9_.:-]+(?:\.\*)?$/.test(target)) {
    throw new GovernanceStoreError("KILL_SWITCH_CAPABILITY_INVALID", 400, "Capability target must be a capability name or a namespace ending in .*.");
  }
}

function validateReason(reason: string): void {
  if (typeof reason !== "string" || reason.trim().length < 10 || reason.length > MAX_KILL_SWITCH_REASON_LENGTH) {
    throw new GovernanceStoreError("KILL_SWITCH_REASON_INVALID", 400, `Reason must contain 10–${MAX_KILL_SWITCH_REASON_LENGTH} characters.`);
  }
}

export function serializeDurableKillSwitchPayload(order: {
  orderId: string;
  consortiumId: string | null;
  scope: string;
  target: string;
  reason: string;
  createdAt: Date;
  proposalExpiresAt: Date | null;
}): string {
  return JSON.stringify([
    "skillos.kill-switch.activation.v1",
    order.orderId,
    order.consortiumId,
    order.scope,
    order.target,
    order.reason,
    order.createdAt.toISOString(),
    order.proposalExpiresAt?.toISOString() ?? null,
  ]);
}

export function serializeDurableDeactivationPayload(params: {
  proposalId: string;
  orderId: string;
  consortiumId: string;
  scope: string;
  target: string;
  reason: string;
  createdAt: Date;
  expiresAt: Date;
}): string {
  return JSON.stringify([
    "skillos.kill-switch.deactivation.v1",
    params.proposalId,
    params.orderId,
    params.consortiumId,
    params.scope,
    params.target,
    params.reason,
    params.createdAt.toISOString(),
    params.expiresAt.toISOString(),
  ]);
}

function isOrderActive(order: {
  status: string;
  deactivatedAt: Date | null;
}, now: Date): boolean {
  return ["ACTIVE", "DEACTIVATION_SCHEDULED"].includes(order.status) &&
    (!order.deactivatedAt || order.deactivatedAt > now);
}

export function matchesKillSwitchCapability(target: string, capabilities: string[]): boolean {
  if (target.endsWith(".*")) {
    const namespacePrefix = target.slice(0, -1);
    return capabilities.some((capability) => capability.startsWith(namespacePrefix));
  }
  return capabilities.includes(target);
}

function orderView(order: {
  orderId: string;
  scope: string;
  target: string;
  reason: string;
  initiatedBy: string;
  consortiumId: string | null;
  tenantId: string | null;
  status: string;
  consensusRequired: boolean;
  threshold: number;
  totalTrustees: number;
  eligibleTrusteeDids: Prisma.JsonValue;
  proposalExpiresAt: Date | null;
  createdAt: Date;
  activatedAt: Date | null;
  deactivatedAt: Date | null;
  activationVotes: Array<{ trusteeDid: string; signature: string; signedAt: Date }>;
  deactivationProposals: Array<{
    proposalId: string;
    orderId: string;
    reason: string;
    initiatedBy: string;
    status: string;
    threshold: number;
    totalTrustees: number;
    eligibleTrusteeDids: Prisma.JsonValue;
    expiresAt: Date;
    timelockSeconds: number;
    approvedAt: Date | null;
    createdAt: Date;
    votes: Array<{ trusteeDid: string; signature: string; signedAt: Date }>;
  }>;
}, now = new Date()): KillSwitchOrderView {
  const eligibleTrusteeDids = parseEligibleTrusteeDids(order.eligibleTrusteeDids);
  const displayedStatus = order.status === "PENDING_CONSENSUS" && order.proposalExpiresAt && order.proposalExpiresAt <= now
    ? "EXPIRED"
    : order.status;
  return {
    orderId: order.orderId,
    scope: order.scope as KillSwitchScope,
    target: order.target,
    reason: order.reason,
    initiatedBy: order.initiatedBy,
    consortiumId: order.consortiumId,
    tenantId: order.tenantId,
    status: displayedStatus,
    active: isOrderActive(order, now),
    consensusRequired: order.consensusRequired,
    threshold: order.threshold,
    totalTrustees: order.totalTrustees,
    eligibleTrusteeDids,
    createdAt: order.createdAt.toISOString(),
    proposalExpiresAt: order.proposalExpiresAt?.toISOString() ?? null,
    activatedAt: order.activatedAt?.toISOString() ?? null,
    deactivatedAt: order.deactivatedAt?.toISOString() ?? null,
    signaturePayload: serializeDurableKillSwitchPayload(order),
    signatures: order.activationVotes.map((vote) => ({
      trusteeDid: vote.trusteeDid,
      signature: vote.signature,
      timestamp: Math.floor(vote.signedAt.getTime() / 1000),
    })),
    deactivationProposals: order.deactivationProposals.map((proposal) => ({
      proposalId: proposal.proposalId,
      reason: proposal.reason,
      initiatedBy: proposal.initiatedBy,
      status: proposal.status === "PENDING_CONSENSUS" && proposal.expiresAt <= now ? "EXPIRED" : proposal.status,
      threshold: proposal.threshold,
      totalTrustees: proposal.totalTrustees,
      eligibleTrusteeDids: parseEligibleTrusteeDids(proposal.eligibleTrusteeDids),
      expiresAt: proposal.expiresAt.toISOString(),
      timelockSeconds: proposal.timelockSeconds,
      approvedAt: proposal.approvedAt?.toISOString() ?? null,
      createdAt: proposal.createdAt.toISOString(),
      signaturePayload: serializeDurableDeactivationPayload({
        proposalId: proposal.proposalId,
        orderId: proposal.orderId,
        consortiumId: order.consortiumId ?? "",
        scope: order.scope,
        target: order.target,
        reason: proposal.reason,
        createdAt: proposal.createdAt,
        expiresAt: proposal.expiresAt,
      }),
      signatures: proposal.votes.map((vote) => ({
        trusteeDid: vote.trusteeDid,
        signature: vote.signature,
        timestamp: Math.floor(vote.signedAt.getTime() / 1000),
      })),
    })),
  };
}

const orderRelations = {
  activationVotes: { orderBy: { signedAt: "asc" as const } },
  deactivationProposals: {
    orderBy: { createdAt: "desc" as const },
    include: { votes: { orderBy: { signedAt: "asc" as const } } },
  },
};

export async function listDurableKillSwitchOrders(): Promise<KillSwitchOrderView[]> {
  const orders = await prisma.agentKillSwitchOrder.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: orderRelations,
  });
  return orders.map((order) => orderView(order));
}

export async function getDurableKillSwitchOrder(orderId: string): Promise<KillSwitchOrderView | null> {
  const order = await prisma.agentKillSwitchOrder.findUnique({
    where: { orderId },
    include: orderRelations,
  });
  return order ? orderView(order) : null;
}

export async function createDurableKillSwitchOrder(input: CreateKillSwitchOrderInput): Promise<KillSwitchOrderView> {
  const target = input.target.trim();
  const reason = input.reason.trim();
  validateTarget(input.scope, target, input.tenantId);
  validateReason(reason);
  if (!input.initiatedBy || input.initiatedBy.length > 320) {
    throw new GovernanceStoreError("KILL_SWITCH_ACTOR_INVALID", 400, "An authenticated administrator identity is required.");
  }

  const consensusRequired = input.scope === "GLOBAL" || input.scope === "TENANT" || input.consensusRequired === true;
  const orderId = `ks_${randomUUID()}`;
  const now = new Date();
  const order = await prisma.$transaction(async (transaction) => {
    const snapshot = consensusRequired
      ? await loadTrusteeSnapshot(transaction, input.consortiumId ?? "", "activation", now)
      : null;
    const proposalExpiresAt = snapshot
      ? new Date(now.getTime() + snapshot.expiresInSeconds * 1000)
      : null;
    return transaction.agentKillSwitchOrder.create({
      data: {
        orderId,
        scope: input.scope,
        target,
        reason,
        initiatedBy: input.initiatedBy,
        consortiumId: consensusRequired ? input.consortiumId : input.consortiumId ?? null,
        tenantId: input.tenantId ?? null,
        status: consensusRequired ? "PENDING_CONSENSUS" : "ACTIVE",
        consensusRequired,
        threshold: snapshot?.threshold ?? 0,
        totalTrustees: snapshot?.totalTrustees ?? 0,
        eligibleTrusteeDids: (snapshot?.eligibleTrustees.map((trustee) => trustee.did) ?? []) as Prisma.InputJsonValue,
        proposalExpiresAt,
        createdAt: now,
        activatedAt: consensusRequired ? null : now,
      },
      include: orderRelations,
    });
  }, GOVERNANCE_TRANSACTION_OPTIONS);
  return orderView(order);
}

async function currentEligibleTrustees(
  transaction: Prisma.TransactionClient,
  consortiumId: string,
  eligibleTrusteeDids: string[],
  now: Date,
): Promise<EligibleTrustee[]> {
  if (eligibleTrusteeDids.length === 0) return [];
  const trustees = await transaction.consortiumTrustee.findMany({
    where: {
      consortiumId,
      did: { in: eligibleTrusteeDids },
      status: "ACTIVE",
      expiresAt: { gt: BigInt(Math.floor(now.getTime() / 1000)) },
    },
    select: { did: true, publicKeyHex: true, expiresAt: true },
  });
  return trustees.map((trustee) => ({
    did: trustee.did,
    publicKeyHex: trustee.publicKeyHex.toLowerCase(),
    expiresAt: Number(trustee.expiresAt),
  }));
}

export async function submitDurableKillSwitchVote(input: {
  orderId: string;
  trusteeDid: string;
  signatureHex: string;
}): Promise<{ order: KillSwitchOrderView; approved: boolean; validSignatureCount: number; requiredSignatures: number; remainingNeeded: number }> {
  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "orderId" FROM "agent_kill_switch_orders" WHERE "orderId" = ${input.orderId} FOR UPDATE`;
    const order = await transaction.agentKillSwitchOrder.findUnique({
      where: { orderId: input.orderId },
      include: orderRelations,
    });
    if (!order) throw new GovernanceStoreError("KILL_SWITCH_ORDER_NOT_FOUND", 404, "Kill-switch order was not found.");
    if (!order.consensusRequired || order.status !== "PENDING_CONSENSUS") {
      throw new GovernanceStoreError("KILL_SWITCH_ORDER_NOT_PENDING", 409, "This order is not awaiting activation votes.");
    }
    const now = new Date();
    if (!order.proposalExpiresAt || order.proposalExpiresAt <= now) {
      throw new GovernanceStoreError("KILL_SWITCH_PROPOSAL_EXPIRED", 410, "This activation proposal expired; create a fresh proposal.");
    }
    if (!order.consortiumId) {
      throw new GovernanceStoreError("KILL_SWITCH_CONSORTIUM_MISSING", 409, "The order has no persisted trustee consortium.");
    }

    const eligibleTrusteeDids = parseEligibleTrusteeDids(order.eligibleTrusteeDids);
    if (order.activationVotes.some((vote) => vote.trusteeDid === input.trusteeDid)) {
      throw new GovernanceStoreError("TRUSTEE_ALREADY_VOTED", 409, "This trustee already voted on this order.");
    }

    const signaturePayload = serializeDurableKillSwitchPayload(order);
    const trustees = await currentEligibleTrustees(transaction, order.consortiumId, eligibleTrusteeDids, now);
    const verified = await verifyRegisteredTrusteeSignature({
      database: transaction,
      consortiumId: order.consortiumId,
      eligibleTrusteeDids,
      trusteeDid: input.trusteeDid,
      signatureHex: input.signatureHex,
      payload: signaturePayload,
      now,
      registeredTrustee: trustees.find((trustee) => trustee.did === input.trusteeDid) ?? null,
    });
    const newVote = await transaction.agentKillSwitchActivationVote.create({
      data: {
        orderId: order.orderId,
        trusteeDid: input.trusteeDid,
        signature: input.signatureHex.toLowerCase(),
        publicKeyFingerprint: verified.publicKeyFingerprint,
        signedAt: now,
      },
    });

    const votes = [...order.activationVotes, newVote];
    const validSignatureCount = countEligibleCurrentVotes({ votes, currentlyActiveTrustees: trustees, eligibleTrusteeDids });
    const approved = validSignatureCount >= order.threshold;
    if (approved) {
      await transaction.agentKillSwitchOrder.update({
        where: { orderId: order.orderId },
        data: { status: "ACTIVE", activatedAt: now, proposalExpiresAt: null },
      });
    }
    const updatedOrder = {
      ...order,
      status: approved ? "ACTIVE" : order.status,
      activatedAt: approved ? now : order.activatedAt,
      proposalExpiresAt: approved ? null : order.proposalExpiresAt,
      activationVotes: votes,
    };
    return {
      order: orderView(updatedOrder),
      approved,
      validSignatureCount,
      requiredSignatures: order.threshold,
      remainingNeeded: Math.max(0, order.threshold - validSignatureCount),
    };
  }, GOVERNANCE_TRANSACTION_OPTIONS);
  return result;
}

export async function proposeDurableKillSwitchDeactivation(input: {
  orderId: string;
  reason: string;
  initiatedBy: string;
}): Promise<{
  order: KillSwitchOrderView;
  proposal?: KillSwitchOrderView["deactivationProposals"][number];
  requiresConsensus: boolean;
  status: "DEACTIVATED" | "PENDING_CONSENSUS" | "DEACTIVATION_SCHEDULED";
}> {
  const reason = input.reason.trim();
  validateReason(reason);
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "orderId" FROM "agent_kill_switch_orders" WHERE "orderId" = ${input.orderId} FOR UPDATE`;
    const order = await transaction.agentKillSwitchOrder.findUnique({
      where: { orderId: input.orderId },
      include: orderRelations,
    });
    if (!order) throw new GovernanceStoreError("KILL_SWITCH_ORDER_NOT_FOUND", 404, "Kill-switch order was not found.");
    if (!isOrderActive(order, new Date())) {
      throw new GovernanceStoreError("KILL_SWITCH_ORDER_NOT_ACTIVE", 409, "Only an active kill-switch order can be deactivated.");
    }

    if (!order.consensusRequired) {
      const updated = await transaction.agentKillSwitchOrder.update({
        where: { orderId: order.orderId },
        data: { status: "DEACTIVATED", deactivatedAt: new Date() },
        include: orderRelations,
      });
      return { order: orderView(updated), requiresConsensus: false, status: "DEACTIVATED" };
    }
    if (!order.consortiumId) {
      throw new GovernanceStoreError("KILL_SWITCH_CONSORTIUM_MISSING", 409, "The order has no persisted trustee consortium.");
    }

    const now = new Date();
    const existing = await transaction.agentKillSwitchDeactivationProposal.findFirst({
      where: { orderId: order.orderId, status: "PENDING_CONSENSUS", expiresAt: { gt: now } },
      include: { votes: { orderBy: { signedAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    const proposal = existing ?? await (async () => {
      const snapshot = await loadTrusteeSnapshot(transaction, order.consortiumId!, "deactivation", now);
      return transaction.agentKillSwitchDeactivationProposal.create({
        data: {
          proposalId: `ksd_${randomUUID()}`,
          orderId: order.orderId,
          reason,
          initiatedBy: input.initiatedBy,
          status: "PENDING_CONSENSUS",
          threshold: snapshot.threshold,
          totalTrustees: snapshot.totalTrustees,
          eligibleTrusteeDids: snapshot.eligibleTrustees.map((trustee) => trustee.did) as Prisma.InputJsonValue,
          expiresAt: new Date(now.getTime() + snapshot.expiresInSeconds * 1000),
          timelockSeconds: snapshot.timelockSeconds,
        },
        include: { votes: { orderBy: { signedAt: "asc" } } },
      });
    })();
    const updatedOrder = existing
      ? order
      : { ...order, deactivationProposals: [proposal, ...order.deactivationProposals] };
    const proposalView = {
      proposalId: proposal.proposalId,
      orderId: proposal.orderId,
      consortiumId: order.consortiumId,
      scope: order.scope,
      target: order.target,
      reason: proposal.reason,
      createdAt: proposal.createdAt,
      expiresAt: proposal.expiresAt,
    };
    return {
      order: orderView(updatedOrder),
      proposal: {
        proposalId: proposal.proposalId,
        reason: proposal.reason,
        initiatedBy: proposal.initiatedBy,
        status: proposal.expiresAt <= now && proposal.status === "PENDING_CONSENSUS" ? "EXPIRED" : proposal.status,
        threshold: proposal.threshold,
        totalTrustees: proposal.totalTrustees,
        eligibleTrusteeDids: parseEligibleTrusteeDids(proposal.eligibleTrusteeDids),
        expiresAt: proposal.expiresAt.toISOString(),
        timelockSeconds: proposal.timelockSeconds,
        approvedAt: proposal.approvedAt?.toISOString() ?? null,
        createdAt: proposal.createdAt.toISOString(),
        signaturePayload: serializeDurableDeactivationPayload(proposalView),
        signatures: proposal.votes.map((vote) => ({ trusteeDid: vote.trusteeDid, signature: vote.signature, timestamp: Math.floor(vote.signedAt.getTime() / 1000) })),
      },
      requiresConsensus: true,
      status: "PENDING_CONSENSUS",
    };
  }, GOVERNANCE_TRANSACTION_OPTIONS);
}

export async function submitDurableKillSwitchDeactivationVote(input: {
  proposalId: string;
  trusteeDid: string;
  signatureHex: string;
}): Promise<{ order: KillSwitchOrderView; approved: boolean; validSignatureCount: number; requiredSignatures: number; remainingNeeded: number }> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "proposalId" FROM "agent_kill_switch_deactivation_proposals" WHERE "proposalId" = ${input.proposalId} FOR UPDATE`;
    const proposal = await transaction.agentKillSwitchDeactivationProposal.findUnique({
      where: { proposalId: input.proposalId },
      include: {
        order: { include: orderRelations },
        votes: { orderBy: { signedAt: "asc" } },
      },
    });
    if (!proposal) throw new GovernanceStoreError("KILL_SWITCH_DEACTIVATION_NOT_FOUND", 404, "Deactivation proposal was not found.");
    if (proposal.status !== "PENDING_CONSENSUS") {
      throw new GovernanceStoreError("KILL_SWITCH_DEACTIVATION_NOT_PENDING", 409, "This deactivation proposal is no longer pending.");
    }
    const now = new Date();
    if (proposal.expiresAt <= now) {
      throw new GovernanceStoreError("KILL_SWITCH_PROPOSAL_EXPIRED", 410, "This deactivation proposal expired; create a fresh proposal.");
    }
    if (!proposal.order.consortiumId) {
      throw new GovernanceStoreError("KILL_SWITCH_CONSORTIUM_MISSING", 409, "The order has no persisted trustee consortium.");
    }
    await transaction.$queryRaw`SELECT "orderId" FROM "agent_kill_switch_orders" WHERE "orderId" = ${proposal.orderId} FOR UPDATE`;
    const eligibleTrusteeDids = parseEligibleTrusteeDids(proposal.eligibleTrusteeDids);
    if (proposal.votes.some((vote) => vote.trusteeDid === input.trusteeDid)) {
      throw new GovernanceStoreError("TRUSTEE_ALREADY_VOTED", 409, "This trustee already voted on this proposal.");
    }

    const signaturePayload = serializeDurableDeactivationPayload({
      proposalId: proposal.proposalId,
      orderId: proposal.orderId,
      consortiumId: proposal.order.consortiumId,
      scope: proposal.order.scope,
      target: proposal.order.target,
      reason: proposal.reason,
      createdAt: proposal.createdAt,
      expiresAt: proposal.expiresAt,
    });
    const trustees = await currentEligibleTrustees(transaction, proposal.order.consortiumId, eligibleTrusteeDids, now);
    const verified = await verifyRegisteredTrusteeSignature({
      database: transaction,
      consortiumId: proposal.order.consortiumId,
      eligibleTrusteeDids,
      trusteeDid: input.trusteeDid,
      signatureHex: input.signatureHex,
      payload: signaturePayload,
      now,
      registeredTrustee: trustees.find((trustee) => trustee.did === input.trusteeDid) ?? null,
    });
    const newVote = await transaction.agentKillSwitchDeactivationVote.create({
      data: {
        proposalId: proposal.proposalId,
        trusteeDid: input.trusteeDid,
        signature: input.signatureHex.toLowerCase(),
        publicKeyFingerprint: verified.publicKeyFingerprint,
        signedAt: now,
      },
    });

    const votes = [...proposal.votes, newVote];
    const validSignatureCount = countEligibleCurrentVotes({ votes, currentlyActiveTrustees: trustees, eligibleTrusteeDids });
    const approved = validSignatureCount >= proposal.threshold;
    const effectiveAt = approved
      ? new Date(now.getTime() + proposal.timelockSeconds * 1000)
      : null;
    if (approved) {
      await transaction.agentKillSwitchDeactivationProposal.update({
        where: { proposalId: proposal.proposalId },
        data: { status: "APPROVED", approvedAt: now },
      });
      await transaction.agentKillSwitchOrder.update({
        where: { orderId: proposal.orderId },
        data: {
          status: proposal.timelockSeconds > 0 ? "DEACTIVATION_SCHEDULED" : "DEACTIVATED",
          deactivatedAt: effectiveAt,
        },
      });
    }

    const updatedProposal = {
      proposalId: proposal.proposalId,
      orderId: proposal.orderId,
      reason: proposal.reason,
      initiatedBy: proposal.initiatedBy,
      status: approved ? "APPROVED" : proposal.status,
      threshold: proposal.threshold,
      totalTrustees: proposal.totalTrustees,
      eligibleTrusteeDids: proposal.eligibleTrusteeDids,
      expiresAt: proposal.expiresAt,
      timelockSeconds: proposal.timelockSeconds,
      approvedAt: approved ? now : proposal.approvedAt,
      createdAt: proposal.createdAt,
      votes,
    };
    const updatedOrder = {
      ...proposal.order,
      status: approved
        ? proposal.timelockSeconds > 0 ? "DEACTIVATION_SCHEDULED" : "DEACTIVATED"
        : proposal.order.status,
      deactivatedAt: effectiveAt ?? proposal.order.deactivatedAt,
      deactivationProposals: proposal.order.deactivationProposals.map((existingProposal) =>
        existingProposal.proposalId === proposal.proposalId ? updatedProposal : existingProposal,
      ),
    };
    return {
      order: orderView(updatedOrder),
      approved,
      validSignatureCount,
      requiredSignatures: proposal.threshold,
      remainingNeeded: Math.max(0, proposal.threshold - validSignatureCount),
    };
  }, GOVERNANCE_TRANSACTION_OPTIONS);
}

export async function getDurableKillSwitchStatus(params: {
  capability: string | string[];
  agentId?: string;
  tenantId?: string;
}): Promise<{ blocked: boolean; matchingOrder?: KillSwitchOrderView }> {
  const now = new Date();
  const capabilities = (Array.isArray(params.capability) ? params.capability : [params.capability])
    .map((capability) => capability.trim())
    .filter(Boolean);
  if (capabilities.length === 0) {
    throw new GovernanceStoreError("KILL_SWITCH_CAPABILITY_REQUIRED", 400, "At least one capability is required for an emergency-control check.");
  }
  const scopeFilters: Prisma.AgentKillSwitchOrderWhereInput[] = [
    { scope: "GLOBAL", target: "*" },
    ...capabilities.map((capability) => ({ scope: "CAPABILITY" as const, target: capability })),
    { scope: "CAPABILITY", target: { endsWith: ".*" } },
  ];
  if (params.agentId) scopeFilters.push({ scope: "AGENT", target: params.agentId });
  if (params.tenantId) scopeFilters.push({ scope: "TENANT", target: params.tenantId });

  const candidates = await prisma.agentKillSwitchOrder.findMany({
    where: {
      status: { in: ["ACTIVE", "DEACTIVATION_SCHEDULED"] },
      AND: [
        { OR: [{ deactivatedAt: null }, { deactivatedAt: { gt: now } }] },
        { OR: scopeFilters },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: MAX_ACTIVE_ORDER_CANDIDATES + 1,
    include: orderRelations,
  });
  if (candidates.length > MAX_ACTIVE_ORDER_CANDIDATES) {
    throw new GovernanceStoreError(
      "KILL_SWITCH_STATE_LIMIT",
      503,
      "Emergency-control state exceeds the safe evaluation bound; executions are paused until an administrator reviews the orders.",
    );
  }

  const match = candidates.find((order) => {
    if (order.scope === "CAPABILITY") return matchesKillSwitchCapability(order.target, capabilities);
    return true;
  });
  return match ? { blocked: true, matchingOrder: orderView(match) } : { blocked: false };
}
