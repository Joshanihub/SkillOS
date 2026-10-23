import type { EvidenceReceipt } from "./types";
import { verifySignature } from "./crypto";

/**
 * Canonical signed fields for portable evidence receipts.
 *
 * Database row IDs are omitted. All fields returned as part of an exported
 * receipt are bound to the signature; absent optional values normalize to null.
 */
export function canonicalEvidenceReceiptPayload(receipt: EvidenceReceipt): string {
  return JSON.stringify([
    "skillos.evidence-receipt.v1",
    receipt.signingKeyId,
    receipt.recordSource,
    receipt.recordedByUserId ?? null,
    receipt.receiptId,
    receipt.decisionId,
    receipt.passportJti,
    receipt.policyHash,
    receipt.capability,
    receipt.resource,
    receipt.requestFingerprint,
    receipt.requestMethod ?? null,
    receipt.requestPath ?? null,
    receipt.modelId ?? null,
    receipt.modelProvider ?? null,
    receipt.modelConfigHash ?? null,
    receipt.resultArtifactHash ?? null,
    receipt.resultSize ?? null,
    receipt.approvalId ?? null,
    receipt.outcome,
    receipt.outcomeReason ?? null,
    receipt.errorCode ?? null,
    receipt.cost?.currency ?? null,
    receipt.cost?.amount ?? null,
    receipt.startedAt,
    receipt.completedAt,
    receipt.durationMs ?? null,
    receipt.createdAt,
  ]);
}

/** Verifies Ed25519 integrity only; it does not establish that the key is trusted. */
export async function verifyEvidenceReceiptSignature(
  receipt: EvidenceReceipt,
  publicKey: Uint8Array,
): Promise<boolean> {
  if (publicKey.byteLength !== 32 || !/^[0-9a-f]{128}$/i.test(receipt.signature)) {
    return false;
  }

  return verifySignature(canonicalEvidenceReceiptPayload(receipt), receipt.signature, publicKey);
}
