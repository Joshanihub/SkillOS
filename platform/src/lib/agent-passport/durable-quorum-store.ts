import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { serializeQuorumPayload } from "./quorum";
import {
  countEligibleCurrentVotes,
  GOVERNANCE_TRANSACTION_OPTIONS,
  GovernanceStoreError,
  loadTrusteeSnapshot,
  parseEligibleTrusteeDids,
  verifyRegisteredTrusteeSignature,
  type EligibleTrustee,
} from "./governance-store-shared";

export interface CreateQuorumProposalInput {
  consortiumId: string;
  capability: string;
  resource: string;
  intent: string;
  requestedSignatures?: number;
  validityMinutes?: number;
  createdBy: string;
}

export interface QuorumProposalView {
  proposalId: string;
  consortiumId: string;
  capability: string;
  resource: string;
  intent: string;
  requiredSignatures: number;
  trusteeCount: number;
  eligibleTrusteeDids: string[];
  status: string;
  createdBy: string;
  expiresAt: string;
  createdAt: string;
  signaturePayload: string;
  signatures: Array<{ trusteeDid: string; signature: string; timestamp: number }>;
  validSignatureCount: number;
  remainingNeeded: number;
}

function canonicalPayload(proposal: {
  proposalId: string;
  capability: string;
  resource: string;
  intent: string;
  createdAt: Date;
}): string {
  return serializeQuorumPayload({
    proposalId: proposal.proposalId,
    capability: proposal.capability,
    resource: proposal.resource,
    intent: proposal.intent,
    createdAt: Math.floor(proposal.createdAt.getTime() / 1000),
  });
}

function view(proposal: {
  proposalId: string;
  consortiumId: string;
  capability: string;
  resource: string;
  intent: string;
  requiredSignatures: number;
  trusteeCount: number;
  eligibleTrusteeDids: Prisma.JsonValue;
  status: string;
  createdBy: string;
  expiresAt: Date;
  createdAt: Date;
  votes: Array<{ trusteeDid: string; signature: string; signedAt: Date; publicKeyFingerprint: string }>;
  currentTrusteeKeys?: Array<{ did: string; publicKeyHex: string; expiresAt: number }>;
}): QuorumProposalView {
  const eligibleTrusteeDids = parseEligibleTrusteeDids(proposal.eligibleTrusteeDids);
  const currentTrusteeKeys = proposal.currentTrusteeKeys ?? [];
  const validSignatureCount = countEligibleCurrentVotes({
    votes: proposal.votes,
    currentlyActiveTrustees: currentTrusteeKeys,
    eligibleTrusteeDids,
  });
  const status = proposal.status === "PENDING" && proposal.expiresAt <= new Date() ? "EXPIRED" : proposal.status;
  return {
    proposalId: proposal.proposalId,
    consortiumId: proposal.consortiumId,
    capability: proposal.capability,
    resource: proposal.resource,
    intent: proposal.intent,
    requiredSignatures: proposal.requiredSignatures,
    trusteeCount: proposal.trusteeCount,
    eligibleTrusteeDids,
    status,
    createdBy: proposal.createdBy,
    expiresAt: proposal.expiresAt.toISOString(),
    createdAt: proposal.createdAt.toISOString(),
    signaturePayload: canonicalPayload(proposal),
    signatures: proposal.votes.map((vote) => ({
      trusteeDid: vote.trusteeDid,
      signature: vote.signature,
      timestamp: Math.floor(vote.signedAt.getTime() / 1000),
    })),
    validSignatureCount,
    remainingNeeded: Math.max(0, proposal.requiredSignatures - validSignatureCount),
  };
}

async function withCurrentTrusteeKeys<T extends {
  consortiumId: string;
  eligibleTrusteeDids: Prisma.JsonValue;
  votes: Array<{ trusteeDid: string; publicKeyFingerprint: string }>;
}>(
  proposal: T,
  now = new Date(),
): Promise<T & { currentTrusteeKeys: Array<{ did: string; publicKeyHex: string; expiresAt: number }> }> {
  const eligibleTrusteeDids = parseEligibleTrusteeDids(proposal.eligibleTrusteeDids);
  const currentTrusteeKeys = eligibleTrusteeDids.length === 0
    ? []
    : await prisma.consortiumTrustee.findMany({
        where: {
          consortiumId: proposal.consortiumId,
          did: { in: eligibleTrusteeDids },
          status: "ACTIVE",
          expiresAt: { gt: BigInt(Math.floor(now.getTime() / 1000)) },
        },
        select: { did: true, publicKeyHex: true, expiresAt: true },
      }).then((trustees) => trustees.map((trustee) => ({
        did: trustee.did,
        publicKeyHex: trustee.publicKeyHex.toLowerCase(),
        expiresAt: Number(trustee.expiresAt),
      })));
  return { ...proposal, currentTrusteeKeys };
}

const quorumRelations = { votes: { orderBy: { signedAt: "asc" as const } } };

export async function listDurableQuorumProposals(params: {
  consortiumId: string;
  limit?: number;
}): Promise<QuorumProposalView[]> {
  if (!params.consortiumId) throw new GovernanceStoreError("CONSORTIUM_REQUIRED", 400, "A consortiumId is required to list quorum proposals.");
  const limit = params.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new GovernanceStoreError("PAGE_SIZE_INVALID", 400, "Limit must be an integer from 1 to 100.");
  }
  const proposals = await prisma.agentGovernanceQuorumProposal.findMany({
    where: { consortiumId: params.consortiumId },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: quorumRelations,
  });
  const withKeys = await Promise.all(proposals.map((proposal) => withCurrentTrusteeKeys(proposal)));
  return withKeys.map((proposal) => view(proposal));
}

export async function getDurableQuorumProposal(proposalId: string): Promise<QuorumProposalView | null> {
  const proposal = await prisma.agentGovernanceQuorumProposal.findUnique({
    where: { proposalId },
    include: quorumRelations,
  });
  if (!proposal) return null;
  return view(await withCurrentTrusteeKeys(proposal));
}

export async function createDurableQuorumProposal(input: CreateQuorumProposalInput): Promise<QuorumProposalView> {
  const capability = input.capability.trim();
  const resource = input.resource.trim();
  const intent = input.intent.trim();
  if (!input.consortiumId || input.consortiumId.length > 128) {
    throw new GovernanceStoreError("CONSORTIUM_REQUIRED", 400, "Select the persisted consortium whose trustees will approve this proposal.");
  }
  if (!/^[a-zA-Z0-9_.:-]{1,128}$/.test(capability)) {
    throw new GovernanceStoreError("QUORUM_CAPABILITY_INVALID", 400, "Capability must be a 1–128 character identifier.");
  }
  if (!resource || resource.length > 512 || /[\u0000-\u001f\u007f]/.test(resource)) {
    throw new GovernanceStoreError("QUORUM_RESOURCE_INVALID", 400, "Resource must contain 1–512 printable characters.");
  }
  if (intent.length < 5 || intent.length > 2_000) {
    throw new GovernanceStoreError("QUORUM_INTENT_INVALID", 400, "Intent must contain 5–2,000 characters.");
  }
  const validityMinutes = input.validityMinutes ?? 60;
  if (!Number.isInteger(validityMinutes) || validityMinutes < 5 || validityMinutes > 1440) {
    throw new GovernanceStoreError("QUORUM_VALIDITY_INVALID", 400, "Validity must be an integer from 5 to 1,440 minutes.");
  }
  if (!input.createdBy || input.createdBy.length > 320) {
    throw new GovernanceStoreError("QUORUM_ACTOR_INVALID", 400, "An authenticated administrator identity is required.");
  }

  const now = new Date();
  const proposalId = `agq_${randomUUID()}`;
  const proposal = await prisma.$transaction(async (transaction) => {
    const snapshot = await loadTrusteeSnapshot(transaction, input.consortiumId, "general", now);
    const requiredSignatures = Math.max(input.requestedSignatures ?? snapshot.threshold, snapshot.threshold);
    if (!Number.isInteger(requiredSignatures) || requiredSignatures > snapshot.totalTrustees) {
      throw new GovernanceStoreError(
        "QUORUM_THRESHOLD_INVALID",
        400,
        `Requested signatures must be between the policy minimum (${snapshot.threshold}) and trustee count (${snapshot.totalTrustees}).`,
      );
    }
    const boundedLifetimeSeconds = Math.min(validityMinutes * 60, snapshot.expiresInSeconds);
    if (boundedLifetimeSeconds < 60) {
      throw new GovernanceStoreError("QUORUM_WINDOW_INVALID", 409, "The consortium policy's approval window is too short to create a usable proposal.");
    }
    return transaction.agentGovernanceQuorumProposal.create({
      data: {
        proposalId,
        consortiumId: input.consortiumId,
        capability,
        resource,
        intent,
        requiredSignatures,
        trusteeCount: snapshot.totalTrustees,
        eligibleTrusteeDids: snapshot.eligibleTrustees.map((trustee) => trustee.did) as Prisma.InputJsonValue,
        status: "PENDING",
        createdBy: input.createdBy,
        expiresAt: new Date(now.getTime() + boundedLifetimeSeconds * 1000),
        createdAt: now,
      },
      include: quorumRelations,
    });
  }, GOVERNANCE_TRANSACTION_OPTIONS);
  return view(await withCurrentTrusteeKeys(proposal));
}

export async function submitDurableQuorumVote(input: {
  proposalId: string;
  trusteeDid: string;
  signatureHex: string;
}): Promise<{
  proposal: QuorumProposalView;
  approved: boolean;
  validSignatureCount: number;
  requiredSignatures: number;
  remainingNeeded: number;
}> {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT "proposalId" FROM "agent_governance_quorum_proposals" WHERE "proposalId" = ${input.proposalId} FOR UPDATE`;
    const proposal = await transaction.agentGovernanceQuorumProposal.findUnique({
      where: { proposalId: input.proposalId },
      include: quorumRelations,
    });
    if (!proposal) throw new GovernanceStoreError("QUORUM_PROPOSAL_NOT_FOUND", 404, "Quorum proposal was not found.");
    if (proposal.status !== "PENDING") throw new GovernanceStoreError("QUORUM_PROPOSAL_NOT_PENDING", 409, "This quorum proposal is no longer pending.");
    const now = new Date();
    if (proposal.expiresAt <= now) throw new GovernanceStoreError("QUORUM_PROPOSAL_EXPIRED", 410, "This quorum proposal expired; create a fresh proposal.");
    const eligibleTrusteeDids = parseEligibleTrusteeDids(proposal.eligibleTrusteeDids);
    if (proposal.votes.some((vote) => vote.trusteeDid === input.trusteeDid)) {
      throw new GovernanceStoreError("TRUSTEE_ALREADY_VOTED", 409, "This trustee already voted on this proposal.");
    }
    const signaturePayload = canonicalPayload(proposal);
    const activeTrustees = await transaction.consortiumTrustee.findMany({
      where: {
        consortiumId: proposal.consortiumId,
        did: { in: eligibleTrusteeDids },
        status: "ACTIVE",
        expiresAt: { gt: BigInt(Math.floor(now.getTime() / 1000)) },
      },
      select: { did: true, publicKeyHex: true, expiresAt: true },
    });
    const currentTrusteeKeys: EligibleTrustee[] = activeTrustees.map((trustee) => ({
      did: trustee.did,
      publicKeyHex: trustee.publicKeyHex.toLowerCase(),
      expiresAt: Number(trustee.expiresAt),
    }));
    const verified = await verifyRegisteredTrusteeSignature({
      database: transaction,
      consortiumId: proposal.consortiumId,
      eligibleTrusteeDids,
      trusteeDid: input.trusteeDid,
      signatureHex: input.signatureHex,
      payload: signaturePayload,
      now,
      registeredTrustee: currentTrusteeKeys.find((trustee) => trustee.did === input.trusteeDid) ?? null,
    });
    const newVote = await transaction.agentGovernanceQuorumVote.create({
      data: {
        proposalId: proposal.proposalId,
        trusteeDid: input.trusteeDid,
        signature: input.signatureHex.toLowerCase(),
        publicKeyFingerprint: verified.publicKeyFingerprint,
        signedAt: now,
      },
    });

    const votes = [...proposal.votes, newVote];
    const validSignatureCount = countEligibleCurrentVotes({ votes, currentlyActiveTrustees: currentTrusteeKeys, eligibleTrusteeDids });
    const approved = validSignatureCount >= proposal.requiredSignatures;
    if (approved) {
      await transaction.agentGovernanceQuorumProposal.update({
        where: { proposalId: proposal.proposalId },
        data: { status: "APPROVED" },
      });
    }
    const proposalView = view({
      ...proposal,
      status: approved ? "APPROVED" : proposal.status,
      votes,
      currentTrusteeKeys,
    });
    return {
      proposal: proposalView,
      approved,
      validSignatureCount,
      requiredSignatures: proposal.requiredSignatures,
      remainingNeeded: Math.max(0, proposal.requiredSignatures - validSignatureCount),
    };
  }, GOVERNANCE_TRANSACTION_OPTIONS);
}
