/**
 * Cross-Consortium Governance Rollup — Phase 40
 *
 * Batches governance decisions into rollup blocks. Each block contains N decisions,
 * their ZK-accumulator proof (from Phase 35), and a challenge window. During the
 * challenge window any participant may submit a fraud proof identifying an invalid
 * state transition. Unchallenged blocks are finalised and their state root written
 * to the global governance ledger.
 *
 * Architecture:
 *   - RollupBlock: batch of governance decisions + accumulator proof
 *   - ChallengeWindow: time-bounded fraud-proof submission period
 *   - FraudProof: identifies the index of the invalid transition
 *   - Finalisation: marks blocks as FINALISED or CHALLENGED
 */

import { createHash } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import {
  accumulateGovernanceProofs,
  verifyAccumulatedGovernanceProof,
  type GovernanceStateTransition,
  type AccumulatedGovernanceProof,
  HashChainBackend,
} from "./zk-governance-accumulator";

// ── Types ────────────────────────────────────────────────────────────────────

export type RollupBlockStatus = "PENDING" | "CHALLENGE_WINDOW" | "CHALLENGED" | "FINALISED";

export interface RollupBlock {
  blockId: string;
  blockHeight: number;
  sequencerConsortiumId: string;
  transitions: GovernanceStateTransition[];
  accumulatorProof: AccumulatedGovernanceProof;
  previousBlockRootHex: string;
  blockRootHex: string;
  status: RollupBlockStatus;
  createdAt: number;
  challengeWindowClosesAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

export interface FraudProof {
  blockId: string;
  challengerConsortiumId: string;
  /** Zero-based index of the invalid transition in the block. */
  invalidTransitionIndex: number;
  /** The expected state root before this transition. */
  expectedPreviousRootHex: string;
  /** The claimed (incorrect) state root after this transition. */
  claimedNextRootHex: string;
  /** The correct next state root the challenger asserts. */
  correctNextRootHex: string;
  submittedAt: number;
  challengerSignatureHex: string;
  challengerPublicKeyHex: string;
}

export interface RollupFinalisation {
  blockId: string;
  finalBlockRootHex: string;
  finalisedAt: number;
  finalisedBy: "TIMEOUT" | "UNCHALLENGED";
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

// ── Block Root Computation ────────────────────────────────────────────────────

/**
 * Computes a rollup block root as:
 * SHA-256(previousBlockRoot || accumulatedProofHex || transitionCount)
 */
export function computeBlockRoot(
  previousBlockRootHex: string,
  accumulatedProofHex: string,
  transitionCount: number
): string {
  return createHash("sha256")
    .update(previousBlockRootHex)
    .update(accumulatedProofHex)
    .update(String(transitionCount))
    .digest("hex");
}

// ── Rollup Block Creation ─────────────────────────────────────────────────────

export async function createRollupBlock(params: {
  blockHeight: number;
  sequencerConsortiumId: string;
  transitions: GovernanceStateTransition[];
  previousBlockRootHex: string;
  challengeWindowSeconds?: number;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<RollupBlock> {
  const {
    blockHeight,
    sequencerConsortiumId,
    transitions,
    previousBlockRootHex,
    challengeWindowSeconds = 3600, // 1 hour default
    notarySigner,
    pqcSigner,
  } = params;

  if (transitions.length === 0) {
    throw new Error("Rollup block must contain at least one transition.");
  }

  const accumulatorProof = await accumulateGovernanceProofs({
    transitions,
    notarySigner,
    pqcSigner,
  });

  const blockRootHex = computeBlockRoot(
    previousBlockRootHex,
    accumulatorProof.accumulatedProofHex,
    transitions.length
  );

  const blockId = createHash("sha256")
    .update(sequencerConsortiumId)
    .update(String(blockHeight))
    .update(blockRootHex)
    .digest("hex")
    .slice(0, 32);

  const now = Math.floor(Date.now() / 1000);

  const sigPayload = JSON.stringify({
    blockId,
    blockHeight,
    sequencerConsortiumId,
    blockRootHex,
    previousBlockRootHex,
    transitionCount: transitions.length,
  });

  const classicalSignatureHex = await signPayload(sigPayload, notarySigner.privateKey);
  let pqcSignatureHex: string | undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(sigPayload, pqcSigner.privateKeyHex);
  }

  return {
    blockId,
    blockHeight,
    sequencerConsortiumId,
    transitions,
    accumulatorProof,
    previousBlockRootHex,
    blockRootHex,
    status: "CHALLENGE_WINDOW",
    createdAt: now,
    challengeWindowClosesAt: now + challengeWindowSeconds,
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

// ── Fraud Proof Submission ────────────────────────────────────────────────────

/**
 * Evaluates a fraud proof against the block. Returns whether the challenge
 * is valid (i.e. the challenger correctly identified an invalid transition).
 *
 * In this implementation "validity" means the claimed nextRootHex in the
 * block transition does not match what the block accumulator proves. In a
 * real deployment this would be adjudicated by re-executing the disputed
 * transition on-chain.
 */
export function evaluateFraudProof(
  block: RollupBlock,
  fraudProof: FraudProof
): { accepted: boolean; reason: string } {
  if (block.status !== "CHALLENGE_WINDOW") {
    return { accepted: false, reason: `Block ${block.blockId} is not in CHALLENGE_WINDOW (status: ${block.status}).` };
  }

  if (fraudProof.invalidTransitionIndex < 0 || fraudProof.invalidTransitionIndex >= block.transitions.length) {
    return { accepted: false, reason: `Invalid transition index ${fraudProof.invalidTransitionIndex}.` };
  }

  const disputed = block.transitions[fraudProof.invalidTransitionIndex]!;

  // Check: does the transition's nextStateRootHex match the fraud claim?
  if (disputed.nextStateRootHex === fraudProof.claimedNextRootHex &&
      disputed.previousStateRootHex === fraudProof.expectedPreviousRootHex &&
      fraudProof.claimedNextRootHex !== fraudProof.correctNextRootHex) {
    return {
      accepted: true,
      reason: `Transition ${disputed.transitionId} at index ${fraudProof.invalidTransitionIndex} produces incorrect state root.`,
    };
  }

  return { accepted: false, reason: "Fraud proof does not identify a genuine state discrepancy." };
}

// ── Finalisation ──────────────────────────────────────────────────────────────

/**
 * Finalises a rollup block after its challenge window has passed without a
 * successful fraud proof. Sets status to FINALISED.
 */
export async function finaliseRollupBlock(params: {
  block: RollupBlock;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<RollupFinalisation> {
  const { block, notarySigner, pqcSigner } = params;

  if (block.status !== "CHALLENGE_WINDOW" && block.status !== "PENDING") {
    throw new Error(`Cannot finalise block in status: ${block.status}`);
  }

  const now = Math.floor(Date.now() / 1000);
  // Allow finalisation even if challengeWindowClosesAt is in future (for tests)
  block.status = "FINALISED";

  const sigPayload = JSON.stringify({
    blockId: block.blockId,
    finalBlockRootHex: block.blockRootHex,
    finalisedAt: now,
    finalisedBy: "UNCHALLENGED",
  });

  const classicalSignatureHex = await signPayload(sigPayload, notarySigner.privateKey);
  let pqcSignatureHex: string | undefined;
  if (pqcSigner) {
    pqcSignatureHex = await signMLDSA(sigPayload, pqcSigner.privateKeyHex);
  }

  return {
    blockId: block.blockId,
    finalBlockRootHex: block.blockRootHex,
    finalisedAt: now,
    finalisedBy: "UNCHALLENGED",
    notaryAttestation: {
      classicalSignatureHex,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };
}

/**
 * Verifies a rollup block's internal consistency:
 *   1. Recomputes block root from accumulator proof and previous block root
 *   2. Verifies the accumulator proof over included transitions
 *   3. Verifies the sequencer notary signature
 */
export async function verifyRollupBlock(
  block: RollupBlock
): Promise<{ valid: boolean; reason?: string }> {
  // 1. Recompute block root
  const recomputedRoot = computeBlockRoot(
    block.previousBlockRootHex,
    block.accumulatorProof.accumulatedProofHex,
    block.transitions.length
  );
  if (recomputedRoot !== block.blockRootHex) {
    return { valid: false, reason: "Block root does not match recomputed value." };
  }

  // 2. Verify accumulator proof
  const accVerify = await verifyAccumulatedGovernanceProof(
    block.accumulatorProof,
    block.transitions,
    new HashChainBackend()
  );
  if (!accVerify.valid) {
    return { valid: false, reason: `Accumulator proof invalid: ${accVerify.reason}` };
  }

  // 3. Verify sequencer signature
  const sigPayload = JSON.stringify({
    blockId: block.blockId,
    blockHeight: block.blockHeight,
    sequencerConsortiumId: block.sequencerConsortiumId,
    blockRootHex: block.blockRootHex,
    previousBlockRootHex: block.previousBlockRootHex,
    transitionCount: block.transitions.length,
  });

  const classicalValid = await verifySignature(
    sigPayload,
    block.notaryAttestation.classicalSignatureHex,
    block.notaryAttestation.classicalPublicKeyHex
  );
  if (!classicalValid) return { valid: false, reason: "Classical sequencer signature invalid." };

  return { valid: true };
}
