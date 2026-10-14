/**
 * Cross-Consortium Interactive Fraud Proofs & Optimistic Slashing — Phase 27
 *
 * Implements an interactive bisection dispute game between sovereign consortiums.
 * When an agent performs unauthorized actions or an edge node commits fraud,
 * a challenger consortium disputes the execution trace in O(log N) bisection rounds.
 * Once narrowed to a single step, the one-step fraud proof triggers atomic slashing.
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { putCasBlob } from "./cas-storage";

export type DisputeStatus = "INITIATED" | "BISECTING" | "RESOLVED_SLASHED" | "DISMISSED";

export interface ExecutionStepTrace {
  stepIndex: number;
  inputStateHash: string;
  outputStateHash: string;
  actionType: "SKILL_INVOCATION" | "STATE_MUTATION" | "TOKEN_TRANSFER";
  payload: string;
}

export interface DisputeSession {
  disputeId: string;
  bridgeId: string;
  challengerConsortiumId: string;
  defenderConsortiumId: string;
  violatingAgentDid: string;
  claimedTraceRoot: string;
  totalSteps: number;
  currentRange: [number, number]; // [low, high]
  turn: "CHALLENGER" | "DEFENDER";
  status: DisputeStatus;
  createdAt: number;
  lastActionAt: number;
  turnTimeoutMs?: number;
  bisectionHistory: {
    round: number;
    midpoint: number;
    challengerAgreesWithLow: boolean;
    timestamp: number;
  }[];
}

export interface OneStepFraudProof {
  disputeId: string;
  stepIndex: number;
  stepTrace: ExecutionStepTrace;
  authorizedSkills: string[];
  merkleProofToTraceRoot: string[];
  fraudReason: "UNAUTHORIZED_SKILL" | "INVALID_STATE_TRANSITION" | "SPEND_CAP_EXCEEDED";
}

export interface SlashSettlementReceipt {
  settlementId: string;
  disputeId: string;
  slashedConsortiumId: string;
  rewardRecipientConsortiumId: string;
  slashPenaltyUsd: number;
  settledAt: number;
  casUri?: string;
  dualAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex: string;
    pqcPublicKeyHex: string;
  };
}

/**
 * Initializes a new optimistic fraud challenge against a suspicious execution trace.
 */
export function initiateFraudChallenge(params: {
  bridgeId: string;
  challengerConsortiumId: string;
  defenderConsortiumId: string;
  violatingAgentDid: string;
  claimedTraceRoot: string;
  totalSteps: number;
  turnTimeoutMs?: number;
}): DisputeSession {
  const {
    bridgeId,
    challengerConsortiumId,
    defenderConsortiumId,
    violatingAgentDid,
    claimedTraceRoot,
    totalSteps,
    turnTimeoutMs = 86400000, // 24 hours default
  } = params;

  if (totalSteps < 1) {
    throw new Error("[FraudProof] Total execution steps must be >= 1.");
  }

  const disputeId = `dispute_${randomBytes(12).toString("hex")}`;
  const now = Date.now();

  return {
    disputeId,
    bridgeId,
    challengerConsortiumId,
    defenderConsortiumId,
    violatingAgentDid,
    claimedTraceRoot,
    totalSteps,
    currentRange: [0, totalSteps - 1],
    turn: "DEFENDER",
    status: totalSteps === 1 ? "BISECTING" : "INITIATED",
    createdAt: now,
    lastActionAt: now,
    turnTimeoutMs,
    bisectionHistory: [],
  };
}

/**
 * Executes a bisection round dividing the suspect trace range in half.
 */
export function bisectChallengeStep(
  session: DisputeSession,
  challengerAgreesWithMidpointLow: boolean
): DisputeSession {
  if (session.status !== "INITIATED" && session.status !== "BISECTING") {
    throw new Error(`Cannot bisect dispute in status ${session.status}`);
  }

  const [low, high] = session.currentRange;
  if (low >= high) {
    throw new Error("[FraudProof] Range already narrowed to a single step. Submit one-step proof.");
  }

  const mid = Math.floor((low + high) / 2);
  const nextRange: [number, number] = challengerAgreesWithMidpointLow
    ? [mid + 1, high] // Disagreement in upper half
    : [low, mid]; // Disagreement in lower half

  const nextHistory = [
    ...session.bisectionHistory,
    {
      round: session.bisectionHistory.length + 1,
      midpoint: mid,
      challengerAgreesWithLow: challengerAgreesWithMidpointLow,
      timestamp: Date.now(),
    },
  ];

  return {
    ...session,
    currentRange: nextRange,
    status: "BISECTING",
    lastActionAt: Date.now(),
    turn: session.turn === "CHALLENGER" ? "DEFENDER" : "CHALLENGER",
    bisectionHistory: nextHistory,
  };
}

/**
 * Evaluates a single-step execution proof once bisection has narrowed the range to 1 step.
 */
export function verifyOneStepFraudProof(proof: OneStepFraudProof): {
  isFraudulent: boolean;
  reason?: string;
} {
  const { stepTrace, authorizedSkills } = proof;

  if (stepTrace.actionType === "SKILL_INVOCATION") {
    // If action is skill invocation, check if payload skill is authorized
    if (!authorizedSkills.includes(stepTrace.payload)) {
      return {
        isFraudulent: true,
        reason: `Unauthorized skill invocation: "${stepTrace.payload}" not in authorized list [${authorizedSkills.join(", ")}]`,
      };
    }
  }

  // Check state transition integrity
  const expectedOutHash = createHash("sha256")
    .update(`TRANSITION|${stepTrace.inputStateHash}|${stepTrace.actionType}|${stepTrace.payload}`)
    .digest("hex");

  if (expectedOutHash !== stepTrace.outputStateHash) {
    return {
      isFraudulent: true,
      reason: "Invalid state transition: output state hash does not match deterministic evaluation",
    };
  }

  return { isFraudulent: false };
}

/**
 * Finalizes dispute and creates a signed slash settlement receipt.
 */
export async function finalizeSlashSettlement(params: {
  session: DisputeSession;
  fraudProof: OneStepFraudProof;
  slashPenaltyUsd: number;
  arbitratorNotaries: {
    classicalSigner: { privateKey: Uint8Array | string; publicKeyHex: string };
    pqcSigner: { privateKeyHex: string; publicKeyHex: string };
  };
  anchorToCas?: boolean;
}): Promise<SlashSettlementReceipt> {
  const { session, fraudProof, slashPenaltyUsd, arbitratorNotaries, anchorToCas = true } = params;

  const verification = verifyOneStepFraudProof(fraudProof);
  if (!verification.isFraudulent) {
    throw new Error("[FraudProof] Cannot settle slash: proof does not demonstrate fraudulent execution.");
  }

  const settlementId = `slash_settle_${randomBytes(12).toString("hex")}`;
  const settledAt = Date.now();

  const canonicalPayload = JSON.stringify({
    settlementId,
    disputeId: session.disputeId,
    slashedConsortiumId: session.defenderConsortiumId,
    rewardRecipientConsortiumId: session.challengerConsortiumId,
    slashPenaltyUsd,
    settledAt,
    fraudReason: verification.reason,
  });

  const classicalSig = await signPayload(
    canonicalPayload,
    arbitratorNotaries.classicalSigner.privateKey
  );
  const pqcSig = await signMLDSA(
    canonicalPayload,
    arbitratorNotaries.pqcSigner.privateKeyHex,
    "ML-DSA-65"
  );

  const receipt: SlashSettlementReceipt = {
    settlementId,
    disputeId: session.disputeId,
    slashedConsortiumId: session.defenderConsortiumId,
    rewardRecipientConsortiumId: session.challengerConsortiumId,
    slashPenaltyUsd,
    settledAt,
    dualAttestation: {
      classicalSignatureHex: classicalSig,
      classicalPublicKeyHex: arbitratorNotaries.classicalSigner.publicKeyHex,
      pqcSignatureHex: pqcSig,
      pqcPublicKeyHex: arbitratorNotaries.pqcSigner.publicKeyHex,
    },
  };

  if (anchorToCas) {
    try {
      const casRef = await putCasBlob(JSON.stringify(receipt, null, 2), {
        contentType: "application/json",
        cloudPush: false,
      });
      receipt.casUri = casRef.uri;
    } catch (err) {
      console.warn("[FraudProof] Failed to anchor slash settlement to CAS:", err);
    }
  }

  return receipt;
}

/**
 * Claims a default dispute victory if the current turn's party exceeds their turn timeout clock.
 * Implements "The One Decision Requiring Revisit As The System Grows":
 * Enforceable turn timeout clock with automatic default slashing for unresponsiveness
 * (liveness attack prevention).
 */
export async function claimTimeoutVictory(params: {
  session: DisputeSession;
  currentTimeMs: number;
  slashPenaltyUsd: number;
  arbitratorNotaries: {
    classicalSigner: { privateKey: Uint8Array | string; publicKeyHex: string };
    pqcSigner: { privateKeyHex: string; publicKeyHex: string };
  };
  anchorToCas?: boolean;
}): Promise<{
  outcome: "SLASHED_DEFENDER" | "DISMISSED_CHALLENGER";
  settlementReceipt?: SlashSettlementReceipt;
  updatedSession: DisputeSession;
}> {
  const { session, currentTimeMs, slashPenaltyUsd, arbitratorNotaries, anchorToCas = true } = params;

  const timeoutMs = session.turnTimeoutMs || 86400000;
  const elapsed = currentTimeMs - session.lastActionAt;

  if (elapsed < timeoutMs) {
    throw new Error(
      `[FraudProof] Turn timeout has not elapsed yet: ${elapsed}ms elapsed < ${timeoutMs}ms required.`
    );
  }

  if (session.turn === "DEFENDER") {
    // Defender stalled: default victory for challenger -> defender is slashed
    const settlementId = `timeout_slash_${randomBytes(12).toString("hex")}`;
    const settledAt = currentTimeMs;

    const canonicalPayload = JSON.stringify({
      settlementId,
      disputeId: session.disputeId,
      slashedConsortiumId: session.defenderConsortiumId,
      rewardRecipientConsortiumId: session.challengerConsortiumId,
      slashPenaltyUsd,
      settledAt,
      fraudReason: "LIVENESS_TIMEOUT_SLASH: Defender failed to respond before timeout expiration",
    });

    const classicalSig = await signPayload(
      canonicalPayload,
      arbitratorNotaries.classicalSigner.privateKey
    );
    const pqcSig = await signMLDSA(
      canonicalPayload,
      arbitratorNotaries.pqcSigner.privateKeyHex,
      "ML-DSA-65"
    );

    const settlementReceipt: SlashSettlementReceipt = {
      settlementId,
      disputeId: session.disputeId,
      slashedConsortiumId: session.defenderConsortiumId,
      rewardRecipientConsortiumId: session.challengerConsortiumId,
      slashPenaltyUsd,
      settledAt,
      dualAttestation: {
        classicalSignatureHex: classicalSig,
        classicalPublicKeyHex: arbitratorNotaries.classicalSigner.publicKeyHex,
        pqcSignatureHex: pqcSig,
        pqcPublicKeyHex: arbitratorNotaries.pqcSigner.publicKeyHex,
      },
    };

    if (anchorToCas) {
      try {
        const casRef = await putCasBlob(JSON.stringify(settlementReceipt, null, 2), {
          contentType: "application/json",
          cloudPush: false,
        });
        settlementReceipt.casUri = casRef.uri;
      } catch (err) {
        console.warn("[FraudProof] Failed to anchor timeout slash settlement to CAS:", err);
      }
    }

    const updatedSession: DisputeSession = {
      ...session,
      status: "RESOLVED_SLASHED",
      lastActionAt: currentTimeMs,
    };

    return { outcome: "SLASHED_DEFENDER", settlementReceipt, updatedSession };
  } else {
    // Challenger stalled: challenge abandoned -> dismissed
    const updatedSession: DisputeSession = {
      ...session,
      status: "DISMISSED",
      lastActionAt: currentTimeMs,
    };

    return { outcome: "DISMISSED_CHALLENGER", updatedSession };
  }
}

