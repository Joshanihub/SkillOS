/**
 * Autonomous Agent Capability Marketplace — Phase 39
 *
 * Implements a sealed-bid second-price (Vickrey) capability auction.
 * Agents bid for scarce capability slots (e.g., GPU quota, API rate limits).
 * The winner pays the second-highest bid price — incentivising truthful bidding.
 *
 * Lifecycle:
 *   1. Seller lists a capability slot with a reserve price
 *   2. Bidders submit sealed (hashed) bids with escrow deposits
 *   3. After the auction window closes, bids are revealed
 *   4. Winner: highest revealed bid >= reserve; pays second-highest price
 *   5. Settlement: winner capability transferred, non-winners refunded
 *   6. All settlements are anchored in a Merkle transaction log
 */

import { createHash } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

// ── Types ────────────────────────────────────────────────────────────────────

export interface CapabilityListing {
  listingId: string;
  sellerAgentDid: string;
  capabilityType: string;
  description: string;
  reservePriceUsd: number;
  slotCount: number;
  auctionClosesAt: number; // Unix epoch seconds
  createdAt: number;
}

export interface SealedBid {
  listingId: string;
  bidderAgentDid: string;
  /** SHA-256(bidAmountUsd || nonce) — hides the bid until reveal phase. */
  bidCommitmentHex: string;
  /** Escrow deposit must be >= reserve price to be eligible. */
  escrowDepositUsd: number;
  submittedAt: number;
}

export interface RevealedBid {
  listingId: string;
  bidderAgentDid: string;
  bidAmountUsd: number;
  nonce: string;
  /** Must match original SealedBid.bidCommitmentHex. */
  bidCommitmentHex: string;
}

export interface AuctionSettlement {
  listingId: string;
  winnerAgentDid: string | null; // null if no valid bid >= reserve
  clearingPriceUsd: number;     // Second-highest bid (Vickrey price)
  winnerBidUsd: number;
  slotAwarded: boolean;
  refunds: Array<{ agentDid: string; refundUsd: number }>;
  settlementMerkleRoot: string;
  settledAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

// ── Commitment Helpers ───────────────────────────────────────────────────────

/**
 * Creates a sealed bid commitment: SHA-256(bidAmountUsd || ":" || nonce)
 */
export function sealBid(bidAmountUsd: number, nonce: string): string {
  return createHash("sha256")
    .update(String(bidAmountUsd))
    .update(":")
    .update(nonce)
    .digest("hex");
}

/**
 * Verifies a revealed bid matches its original sealed commitment.
 */
export function verifyBidReveal(revealed: RevealedBid): boolean {
  const expected = sealBid(revealed.bidAmountUsd, revealed.nonce);
  return expected === revealed.bidCommitmentHex;
}

// ── Vickrey Auction Settlement ────────────────────────────────────────────────

/**
 * Settles a sealed-bid second-price auction.
 *
 * Rules:
 *   - Only bids with matching commitments and escrow >= reserve are valid
 *   - Winner: highest valid bid >= reserve price
 *   - Clearing price: second-highest valid bid (or reserve if only one valid bid)
 *   - All non-winners receive full escrow refund
 *   - Winner receives refund of (escrow - clearingPrice)
 */
export async function settleCapabilityAuction(params: {
  listing: CapabilityListing;
  sealedBids: SealedBid[];
  revealedBids: RevealedBid[];
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<AuctionSettlement> {
  const { listing, sealedBids, revealedBids, notarySigner, pqcSigner } = params;

  // Build escrow map
  const escrowMap = new Map<string, number>();
  for (const bid of sealedBids) {
    escrowMap.set(bid.bidderAgentDid, bid.escrowDepositUsd);
  }

  // Validate reveals: commitment must match + escrow >= reserve
  const validBids: Array<{ agentDid: string; amount: number; escrow: number }> = [];

  for (const revealed of revealedBids) {
    const escrow = escrowMap.get(revealed.bidderAgentDid) ?? 0;
    if (
      verifyBidReveal(revealed) &&
      escrow >= listing.reservePriceUsd &&
      revealed.bidAmountUsd >= listing.reservePriceUsd
    ) {
      validBids.push({
        agentDid: revealed.bidderAgentDid,
        amount: revealed.bidAmountUsd,
        escrow,
      });
    }
  }

  // Sort descending by bid amount
  validBids.sort((a, b) => b.amount - a.amount);

  let winnerAgentDid: string | null = null;
  let clearingPriceUsd = 0;
  let winnerBidUsd = 0;
  let slotAwarded = false;
  const refunds: Array<{ agentDid: string; refundUsd: number }> = [];

  if (validBids.length > 0) {
    const winner = validBids[0]!;
    winnerAgentDid = winner.agentDid;
    winnerBidUsd = winner.amount;
    // Vickrey: second price (or reserve if solo winner)
    clearingPriceUsd = validBids.length > 1 ? validBids[1]!.amount : listing.reservePriceUsd;
    slotAwarded = true;

    // Winner refund: escrow - clearingPrice
    refunds.push({ agentDid: winner.agentDid, refundUsd: winner.escrow - clearingPriceUsd });

    // All other valid bidders: full escrow refund
    for (let i = 1; i < validBids.length; i++) {
      refunds.push({ agentDid: validBids[i]!.agentDid, refundUsd: validBids[i]!.escrow });
    }
  } else {
    // No valid bids: refund all
    for (const bid of sealedBids) {
      refunds.push({ agentDid: bid.bidderAgentDid, refundUsd: bid.escrowDepositUsd });
    }
  }

  // Merkle root over settlement records
  const settlementLeaves = [
    listing.listingId,
    winnerAgentDid ?? "NO_WINNER",
    String(clearingPriceUsd),
    String(slotAwarded),
    ...refunds.map((r) => `${r.agentDid}:${r.refundUsd}`),
  ];
  const settlementMerkleRoot = settlementLeaves.reduce((acc, leaf) =>
    createHash("sha256").update(acc).update(leaf).digest("hex")
  );

  const sigPayload = JSON.stringify({
    listingId: listing.listingId,
    winnerAgentDid,
    clearingPriceUsd,
    winnerBidUsd,
    slotAwarded,
    settlementMerkleRoot,
  });

  const classicalSignatureHex = await signPayload(sigPayload, notarySigner.privateKey);
  let pqcSignatureHex: string | undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(sigPayload, pqcSigner.privateKeyHex);
  }

  return {
    listingId: listing.listingId,
    winnerAgentDid,
    clearingPriceUsd,
    winnerBidUsd,
    slotAwarded,
    refunds,
    settlementMerkleRoot,
    settledAt: Math.floor(Date.now() / 1000),
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Verifies the notary attestation over an auction settlement.
 */
export async function verifyAuctionSettlement(
  settlement: AuctionSettlement
): Promise<{ valid: boolean; reason?: string }> {
  const sigPayload = JSON.stringify({
    listingId: settlement.listingId,
    winnerAgentDid: settlement.winnerAgentDid,
    clearingPriceUsd: settlement.clearingPriceUsd,
    winnerBidUsd: settlement.winnerBidUsd,
    slotAwarded: settlement.slotAwarded,
    settlementMerkleRoot: settlement.settlementMerkleRoot,
  });

  const classicalValid = await verifySignature(
    sigPayload,
    settlement.notaryAttestation.classicalSignatureHex,
    settlement.notaryAttestation.classicalPublicKeyHex
  );
  if (!classicalValid) return { valid: false, reason: "Classical notary signature invalid." };

  if (settlement.notaryAttestation.pqcSignatureHex && settlement.notaryAttestation.pqcPublicKeyHex) {
    const pqcValid = await verifyMLDSA(
      sigPayload,
      settlement.notaryAttestation.pqcSignatureHex,
      settlement.notaryAttestation.pqcPublicKeyHex
    );
    if (!pqcValid) return { valid: false, reason: "PQC ML-DSA signature invalid." };
  }

  return { valid: true };
}
