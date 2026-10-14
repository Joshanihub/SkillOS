/**
 * Sovereign Agent Capability Escrow & Bond Staking — Phase 29
 *
 * Enforces economic security for high-risk autonomous agent operations.
 * Requires agents to stake a cryptographic bond in escrow before executing Tier 4/5 actions.
 * Bonds auto-release after a challenge window if no certified fraud or slash receipt is filed,
 * or are forfeited upon verified slash settlement.
 */

import { createHash, randomBytes } from "crypto";
import { signPayload, verifySignature } from "./crypto";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";
import { putCasBlob } from "./cas-storage";

export type EscrowStatus = "STAKED" | "RELEASED" | "SLASHED";

export interface BondDeposit {
  bondId: string;
  agentDid: string;
  consortiumId: string;
  stakedAmountUsd: number;
  operationType: string;
  challengeWindowMs: number;
  stakedAt: number;
  unlocksAt: number;
  status: EscrowStatus;
  escrowNotaryPublicKeyHex: string;
  bondCommitmentHex: string;
  casUri?: string;
}

export interface EscrowReleaseReceipt {
  releaseId: string;
  bondId: string;
  releasedToDid: string;
  amountRefundedUsd: number;
  releasedAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

export interface EscrowSlashReceipt {
  slashId: string;
  bondId: string;
  slashedAmountUsd: number;
  beneficiaryConsortiumId: string;
  evidenceReceiptId: string;
  slashedAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

/**
 * Creates and stakes a capability bond for high-risk execution.
 */
export async function stakeCapabilityBond(params: {
  agentDid: string;
  consortiumId: string;
  stakedAmountUsd: number;
  operationType: string;
  challengeWindowMs?: number;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
  anchorToCas?: boolean;
}): Promise<BondDeposit> {
  const {
    agentDid,
    consortiumId,
    stakedAmountUsd,
    operationType,
    challengeWindowMs = 3600000, // 1 hour default
    notarySigner,
    anchorToCas = true,
  } = params;

  if (stakedAmountUsd <= 0) {
    throw new Error("[Escrow] Bond deposit amount must be greater than 0 USD.");
  }

  const bondId = `bond_${randomBytes(12).toString("hex")}`;
  const now = Date.now();
  const unlocksAt = now + challengeWindowMs;

  const bondCommitmentHex = createHash("sha256")
    .update(`BOND|${bondId}|${agentDid}|${consortiumId}|${stakedAmountUsd}|${unlocksAt}`)
    .digest("hex");

  const bond: BondDeposit = {
    bondId,
    agentDid,
    consortiumId,
    stakedAmountUsd,
    operationType,
    challengeWindowMs,
    stakedAt: now,
    unlocksAt,
    status: "STAKED",
    escrowNotaryPublicKeyHex: notarySigner.publicKeyHex,
    bondCommitmentHex,
  };

  if (anchorToCas) {
    try {
      const casRef = await putCasBlob(JSON.stringify(bond, null, 2), {
        contentType: "application/json",
        cloudPush: false,
      });
      bond.casUri = casRef.uri;
    } catch (err) {
      console.warn("[Escrow] Failed to anchor bond to CAS:", err);
    }
  }

  return bond;
}

/**
 * Releases staked bond to the agent if challenge window has passed without disputes.
 */
export async function releaseBondAfterChallengeWindow(params: {
  bond: BondDeposit;
  currentTimeMs: number;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<{ releasedBond: BondDeposit; releaseReceipt: EscrowReleaseReceipt }> {
  const { bond, currentTimeMs, notarySigner, pqcSigner } = params;

  if (bond.status !== "STAKED") {
    throw new Error(`[Escrow] Cannot release bond with status: ${bond.status}`);
  }

  if (currentTimeMs < bond.unlocksAt) {
    throw new Error(
      `[Escrow] Challenge window active. Unlocks at ${bond.unlocksAt}, current is ${currentTimeMs}`
    );
  }

  const releaseId = `rel_${randomBytes(12).toString("hex")}`;
  const canonicalPayload = JSON.stringify({
    releaseId,
    bondId: bond.bondId,
    releasedToDid: bond.agentDid,
    amountRefundedUsd: bond.stakedAmountUsd,
    releasedAt: currentTimeMs,
  });

  const classicalSig = await signPayload(canonicalPayload, notarySigner.privateKey);

  let pqcSig: string | undefined = undefined;
  if (pqcSigner) {
    pqcSig = await signMLDSA(canonicalPayload, pqcSigner.privateKeyHex, "ML-DSA-65");
  }

  const releaseReceipt: EscrowReleaseReceipt = {
    releaseId,
    bondId: bond.bondId,
    releasedToDid: bond.agentDid,
    amountRefundedUsd: bond.stakedAmountUsd,
    releasedAt: currentTimeMs,
    notaryAttestation: {
      classicalSignatureHex: classicalSig,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex: pqcSig,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };

  const releasedBond: BondDeposit = {
    ...bond,
    status: "RELEASED",
  };

  return { releasedBond, releaseReceipt };
}

/**
 * Forfeits and slashes staked bond upon certified fraud evidence or circuit trip.
 */
export async function slashStakedBond(params: {
  bond: BondDeposit;
  evidenceReceiptId: string;
  beneficiaryConsortiumId: string;
  currentTimeMs: number;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<{ slashedBond: BondDeposit; slashReceipt: EscrowSlashReceipt }> {
  const {
    bond,
    evidenceReceiptId,
    beneficiaryConsortiumId,
    currentTimeMs,
    notarySigner,
    pqcSigner,
  } = params;

  if (bond.status !== "STAKED") {
    throw new Error(`[Escrow] Cannot slash bond in status: ${bond.status}`);
  }

  const slashId = `bond_slash_${randomBytes(12).toString("hex")}`;
  const canonicalPayload = JSON.stringify({
    slashId,
    bondId: bond.bondId,
    slashedAmountUsd: bond.stakedAmountUsd,
    beneficiaryConsortiumId,
    evidenceReceiptId,
    slashedAt: currentTimeMs,
  });

  const classicalSig = await signPayload(canonicalPayload, notarySigner.privateKey);

  let pqcSig: string | undefined = undefined;
  if (pqcSigner) {
    pqcSig = await signMLDSA(canonicalPayload, pqcSigner.privateKeyHex, "ML-DSA-65");
  }

  const slashReceipt: EscrowSlashReceipt = {
    slashId,
    bondId: bond.bondId,
    slashedAmountUsd: bond.stakedAmountUsd,
    beneficiaryConsortiumId,
    evidenceReceiptId,
    slashedAt: currentTimeMs,
    notaryAttestation: {
      classicalSignatureHex: classicalSig,
      classicalPublicKeyHex: notarySigner.publicKeyHex,
      pqcSignatureHex: pqcSig,
      pqcPublicKeyHex: pqcSigner?.publicKeyHex,
    },
  };

  const slashedBond: BondDeposit = {
    ...bond,
    status: "SLASHED",
  };

  return { slashedBond, slashReceipt };
}
