/**
 * Multi-Party M-of-N Boardroom Quorum Gate — Phase 3
 *
 * Enforces threshold cryptographic governance for high-consequence operations.
 * Actions such as `financial.transfer`, `infrastructure.destroy`, and `security.override`
 * cannot be authorized by a single operator.
 *
 * Requires M valid Ed25519 signatures from an authorized governance trustee pool of size N.
 */

import { createHash } from "node:crypto";
import { verifySignature } from "./crypto";

export interface QuorumTrustee {
  trusteeId: string;
  name: string;
  publicKey: string;
  role: string;
}

export interface QuorumProposal {
  proposalId: string;
  capability: string;
  resource: string;
  intent: string;
  requiredSignatures: number; // M
  trusteeCount: number;       // N
  signatures: Array<{
    trusteeId: string;
    signature: string;
    timestamp: number;
  }>;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  expiresAt: number;
  createdAt: number;
}

export interface QuorumEvaluationResult {
  approved: boolean;
  validSignatureCount: number;
  requiredSignatures: number;
  remainingNeeded: number;
  proposal: QuorumProposal;
}

/**
 * Serializes the immutable proposal payload that trustees sign.
 */
export function serializeQuorumPayload(proposal: {
  proposalId: string;
  capability: string;
  resource: string;
  intent: string;
  createdAt: number;
}): string {
  return `${proposal.proposalId}:${proposal.capability}:${proposal.resource}:${proposal.intent}:${proposal.createdAt}`;
}

/**
 * Validates trustees' cryptographic signatures and determines if threshold M is satisfied.
 */
export async function evaluateQuorum(
  proposal: QuorumProposal,
  trustees: Map<string, QuorumTrustee>
): Promise<QuorumEvaluationResult> {
  const now = Math.floor(Date.now() / 1000);

  if (proposal.expiresAt < now) {
    proposal.status = "EXPIRED";
    return {
      approved: false,
      validSignatureCount: 0,
      requiredSignatures: proposal.requiredSignatures,
      remainingNeeded: proposal.requiredSignatures,
      proposal,
    };
  }

  const payload = serializeQuorumPayload(proposal);
  const verifiedTrustees = new Set<string>();

  for (const sig of proposal.signatures) {
    const trustee = trustees.get(sig.trusteeId);
    if (!trustee) continue;

    // Prevent double-counting the same trustee
    if (verifiedTrustees.has(sig.trusteeId)) continue;

    const isValid = await verifySignature(payload, sig.signature, trustee.publicKey);
    if (isValid) {
      verifiedTrustees.add(sig.trusteeId);
    }
  }

  const validCount = verifiedTrustees.size;
  const isApproved = validCount >= proposal.requiredSignatures;

  if (isApproved) {
    proposal.status = "APPROVED";
  }

  return {
    approved: isApproved,
    validSignatureCount: validCount,
    requiredSignatures: proposal.requiredSignatures,
    remainingNeeded: Math.max(0, proposal.requiredSignatures - validCount),
    proposal,
  };
}
