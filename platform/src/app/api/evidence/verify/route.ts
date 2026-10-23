/**
 * POST /api/evidence/verify
 * Verifies Ed25519 signature integrity. It does not prove an action occurred or
 * establish key ownership from an untrusted key bundle.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyReceiptSignature } from "@/lib/agent-passport/evidence";
import type { EvidenceReceipt } from "@/lib/agent-passport/types";

const MAX_VERIFY_BODY_BYTES = 64 * 1024;
const LEGACY_OR_ED25519_SIGNATURE = /^(?:[0-9a-f]{64}|[0-9a-f]{128})$/i;
const ED25519_PUBLIC_KEY = /^[0-9a-f]{64}$/i;

const nullableText = z.string().nullable().optional();
const portableReceiptSchema = z.object({
  id: z.string().optional(),
  signingPublicKeyHex: z.string().regex(ED25519_PUBLIC_KEY).optional(),
  receiptId: z.string().min(1),
  signingKeyId: z.string().min(1),
  decisionId: z.string().min(1),
  passportJti: z.string().min(1),
  policyHash: z.string().min(1),
  capability: z.string().min(1),
  resource: z.string().min(1),
  requestFingerprint: z.string().min(1),
  requestMethod: nullableText,
  requestPath: nullableText,
  modelId: nullableText,
  modelProvider: nullableText,
  modelConfigHash: nullableText,
  resultArtifactHash: nullableText,
  resultSize: z.number().int().nonnegative().nullable().optional(),
  approvalId: nullableText,
  outcome: z.enum(["COMPLETED", "FAILED", "NOT_EXECUTED", "INCONCLUSIVE"]),
  outcomeReason: nullableText,
  errorCode: nullableText,
  cost: z.object({ currency: z.string().length(3), amount: z.string() }).nullable().optional(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
  signature: z.string().regex(LEGACY_OR_ED25519_SIGNATURE).optional(),
  createdAt: z.string().datetime(),
  recordSource: z.enum(["LEGACY_UNCLASSIFIED", "SERVER_SIDE_ADAPTER_ASSERTION", "AUTHENTICATED_USER_ASSERTION"]),
  recordedByUserId: nullableText,
}).strict();

const verifyRequestSchema = z.object({
  receiptId: z.string().min(1),
  signature: z.string().regex(LEGACY_OR_ED25519_SIGNATURE),
  receipt: portableReceiptSchema.optional(),
  publicKey: z.string().regex(ED25519_PUBLIC_KEY).optional(),
}).strict();

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_VERIFY_BODY_BYTES) {
      return NextResponse.json({ error: "Request body is too large.", code: "BODY_TOO_LARGE" }, { status: 413 });
    }

    let decodedBody: unknown;
    try {
      decodedBody = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON.", code: "INVALID_JSON" }, { status: 400 });
    }

    const parsed = verifyRequestSchema.safeParse(decodedBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid receipt verification request.", code: "VALIDATION_FAILED", details: parsed.error.issues },
        { status: 400 },
      );
    }

    const { receiptId, signature, receipt: providedReceipt, publicKey } = parsed.data;

    if (!providedReceipt) {
      const record = await prisma.evidenceReceipt.findUnique({
        where: { receiptId },
        include: { signingKey: { select: { keyId: true, publicKey: true } } },
      });

      if (!record) {
        return NextResponse.json({ signatureValid: false, reason: "Receipt not found." });
      }
      if (record.signature !== signature) {
        return NextResponse.json({ signatureValid: false, reason: "Supplied signature does not match the stored signature." });
      }

      // The receipt passport JTI is immutable in the database relation; include it
      // in the signed payload by reading that relation rather than trusting input.
      const passport = await prisma.agentPassport.findUnique({
        where: { id: record.passportId },
        select: { jti: true },
      });
      if (!passport) {
        return NextResponse.json({ signatureValid: false, reason: "Receipt passport reference is missing." });
      }

      const portableReceipt: EvidenceReceipt = {
        id: record.id,
        receiptId: record.receiptId,
        signingKeyId: record.signingKey.keyId,
        decisionId: record.decisionId,
        passportJti: passport.jti,
        policyHash: record.policyHash,
        capability: record.capability,
        resource: record.resource,
        requestFingerprint: record.requestFingerprint,
        requestMethod: record.requestMethod ?? undefined,
        requestPath: record.requestPath ?? undefined,
        modelId: record.modelId ?? undefined,
        modelProvider: record.modelProvider ?? undefined,
        modelConfigHash: record.modelConfigHash ?? undefined,
        resultArtifactHash: record.resultArtifactHash ?? undefined,
        resultSize: record.resultSize ?? undefined,
        approvalId: record.approvalId ?? undefined,
        outcome: record.outcome as EvidenceReceipt["outcome"],
        outcomeReason: record.outcomeReason ?? undefined,
        errorCode: record.errorCode ?? undefined,
        cost: record.costCurrency !== null && record.costAmount !== null
          ? { currency: record.costCurrency, amount: record.costAmount }
          : undefined,
        startedAt: record.startedAt.toISOString(),
        completedAt: record.completedAt.toISOString(),
        durationMs: record.durationMs ?? undefined,
        signature: record.signature,
        createdAt: record.createdAt.toISOString(),
        recordSource: record.recordSource as EvidenceReceipt["recordSource"],
        recordedByUserId: record.recordedByUserId ?? undefined,
      };
      const signatureValid = record.signature === signature
        && await verifyReceiptSignature(portableReceipt, new Uint8Array(record.signingKey.publicKey));

      return NextResponse.json({
        signatureValid,
        verificationMode: "database-associated-key",
        keyTrust: "NOT_INDEPENDENTLY_PINNED",
        verificationScope: "Checks the receipt signature against the public key currently associated with this database record. It does not independently establish key ownership or prove the reported action occurred.",
        reason: signatureValid ? undefined : "The stored signature does not verify as Ed25519 over the complete receipt payload.",
        receipt: signatureValid ? portableReceipt : undefined,
        verifiedAt: new Date().toISOString(),
      });
    }

    if (providedReceipt.receiptId !== receiptId) {
      return NextResponse.json({ signatureValid: false, reason: "Receipt ID does not match the signed receipt." });
    }
    if (providedReceipt.signature && providedReceipt.signature !== signature) {
      return NextResponse.json({ signatureValid: false, reason: "Supplied signature does not match the receipt bundle." });
    }
    const verificationPublicKey = publicKey ?? providedReceipt.signingPublicKeyHex;
    if (!verificationPublicKey) {
      return NextResponse.json({ signatureValid: false, reason: "A public key is required for offline signature verification." });
    }

    const offlineReceipt: EvidenceReceipt = {
      id: providedReceipt.id ?? "",
      receiptId: providedReceipt.receiptId,
      signingKeyId: providedReceipt.signingKeyId,
      decisionId: providedReceipt.decisionId,
      passportJti: providedReceipt.passportJti,
      policyHash: providedReceipt.policyHash,
      capability: providedReceipt.capability,
      resource: providedReceipt.resource,
      requestFingerprint: providedReceipt.requestFingerprint,
      requestMethod: providedReceipt.requestMethod ?? undefined,
      requestPath: providedReceipt.requestPath ?? undefined,
      modelId: providedReceipt.modelId ?? undefined,
      modelProvider: providedReceipt.modelProvider ?? undefined,
      modelConfigHash: providedReceipt.modelConfigHash ?? undefined,
      resultArtifactHash: providedReceipt.resultArtifactHash ?? undefined,
      resultSize: providedReceipt.resultSize ?? undefined,
      approvalId: providedReceipt.approvalId ?? undefined,
      outcome: providedReceipt.outcome,
      outcomeReason: providedReceipt.outcomeReason ?? undefined,
      errorCode: providedReceipt.errorCode ?? undefined,
      cost: providedReceipt.cost ?? undefined,
      startedAt: providedReceipt.startedAt,
      completedAt: providedReceipt.completedAt,
      durationMs: providedReceipt.durationMs ?? undefined,
      signature,
      createdAt: providedReceipt.createdAt,
      recordSource: providedReceipt.recordSource,
      recordedByUserId: providedReceipt.recordedByUserId ?? undefined,
    };

    const signatureValid = await verifyReceiptSignature(offlineReceipt, Buffer.from(verificationPublicKey, "hex"));
    return NextResponse.json({
      signatureValid,
      verificationMode: "offline",
      keyTrust: "CALLER_PROVIDED_UNPINNED",
      verificationScope: "Checks only that this receipt payload verifies under the supplied key. Pin the expected key through a separate trusted channel before relying on signer identity; signature validity does not prove execution occurred.",
      reason: signatureValid ? undefined : "The signature does not verify as Ed25519 over the complete receipt payload.",
      receipt: signatureValid ? offlineReceipt : undefined,
      verifiedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[evidence-verify] Verification error:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Receipt verification is temporarily unavailable.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
