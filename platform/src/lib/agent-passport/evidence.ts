/**
 * Evidence Receipt Generation
 * 
 * Create signed records linking authorization data to a reported execution outcome.
 * 
 * Design principles:
 * - The signature detects changes to the signed receipt fields when verified
 * - Privacy-minimized: store hashes, not full content
 * - Ed25519 signatures are mathematically verifiable against a supplied public key
 * - Portable: can be exported and verified externally
 */

import { prisma } from '@/lib/prisma';
import { sha256, signPayload, generateSecureId } from './crypto';
import { canonicalEvidenceReceiptPayload, verifyEvidenceReceiptSignature } from './evidence-receipt-signature';
import type {
  EvidenceReceipt,
  ExecutionOutcome,
  MoneyAmount,
} from './types';

/**
 * Evidence collection request
 */
export interface CollectEvidenceRequest {
  /** Decision ID that authorized this action */
  decisionId: string;

  /** Passport JTI used */
  passportJti: string;

  /** Capability executed */
  capability: string;

  /** Resource accessed */
  resource: string;

  /** Request details (will be hashed, not stored) */
  request: {
    method: string;
    path: string;
    body?: unknown;
    headers?: Record<string, string>;
  };

  /** Model involvement (if applicable) */
  model?: {
    id: string;
    provider: string;
    config: {
      temperature?: number;
      maxTokens?: number;
      topP?: number;
      [key: string]: unknown;
    };
  };

  /** Result details (will be hashed, not stored) */
  result?: {
    artifact?: unknown;
    size?: number;
  };

  /** Approval reference (if required) */
  approvalId?: string;

  /** Outcome */
  outcome: ExecutionOutcome;
  outcomeReason?: string;
  errorCode?: string;

  /** Cost */
  cost?: MoneyAmount;

  /** Timing */
  startedAt: Date;
  completedAt: Date;

  /** Provenance label for caller-submitted or server adapter assertions. */
  recordSource?: EvidenceReceipt["recordSource"];

  /** Account ID only for authenticated user-submitted assertions. */
  recordedByUserId?: string;
}

const MAX_REQUEST_FINGERPRINT_INPUT_BYTES = 64 * 1024;
const MAX_RESULT_ARTIFACT_BYTES = 2 * 1024 * 1024;

/**
 * Create an evidence receipt
 * 
 * Process:
 * 1. Validate decision exists and matches passport
 * 2. Generate fingerprints (SHA-256) for request/response
 * 3. Calculate duration
 * 4. Sign receipt with Ed25519
 * 5. Store the signed record in the database
 * 6. Return signed receipt
 */
export async function collectEvidence(
  request: CollectEvidenceRequest
): Promise<EvidenceReceipt> {
  const durationMs = request.completedAt.getTime() - request.startedAt.getTime();
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    throw new Error('Evidence timestamps are invalid or completion precedes start.');
  }
  if (!request.request.method.trim() || !request.request.path.trim()) {
    throw new Error('Evidence request method and path are required.');
  }
  if (request.result?.size !== undefined && (!Number.isInteger(request.result.size) || request.result.size < 0)) {
    throw new Error('Evidence result size must be a non-negative integer.');
  }

  // Validate decision exists
  const decision = await prisma.policyDecision.findUnique({
    where: { decisionId: request.decisionId },
    include: {
      passport: {
        select: {
          id: true,
          jti: true,
          policyVersion: true,
        },
      },
    },
  });

  if (!decision) {
    throw new Error(`Decision ${request.decisionId} not found`);
  }

  if (decision.passport.jti !== request.passportJti) {
    throw new Error('Passport JTI mismatch');
  }

  // Generate request fingerprint (exclude secrets)
  const requestFingerprint = await generateRequestFingerprint(request.request);

  // Generate model config hash if present
  let modelConfigHash: string | undefined;
  if (request.model) {
    const configString = JSON.stringify(request.model.config, Object.keys(request.model.config).sort());
    modelConfigHash = await sha256(configString);
  }

  // Generate result artifact hash if present
  let resultArtifactHash: string | undefined;
  if (request.result?.artifact !== undefined) {
    const artifactString = typeof request.result.artifact === 'string'
      ? request.result.artifact
      : JSON.stringify(request.result.artifact);
    if (artifactString === undefined) {
      throw new Error('Evidence result artifact cannot be serialized as JSON.');
    }
    if (Buffer.byteLength(artifactString, 'utf8') > MAX_RESULT_ARTIFACT_BYTES) {
      throw new Error('Evidence result artifact exceeds the configured hashing limit.');
    }
    resultArtifactHash = await sha256(artifactString);
  }

  // Get signing key
  const signingKey = await prisma.ed25519KeyPair.findFirst({
    where: {
      purpose: 'receipt_signing',
      isActive: true,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!signingKey) {
    throw new Error('No active receipt signing key available');
  }

  // Generate unique receipt ID
  const receiptId = `rcpt_${generateSecureId()}`;

  const createdAt = new Date();
  const unsignedReceipt: EvidenceReceipt = {
    id: "",
    receiptId,
    decisionId: request.decisionId,
    passportJti: request.passportJti,
    policyHash: decision.passport.policyVersion,
    capability: request.capability,
    resource: request.resource,
    requestFingerprint,
    requestMethod: request.request.method,
    requestPath: request.request.path,
    modelId: request.model?.id,
    modelProvider: request.model?.provider,
    modelConfigHash,
    resultArtifactHash,
    resultSize: request.result?.size,
    approvalId: request.approvalId,
    outcome: request.outcome,
    outcomeReason: request.outcomeReason,
    errorCode: request.errorCode,
    cost: request.cost,
    startedAt: request.startedAt.toISOString(),
    completedAt: request.completedAt.toISOString(),
    durationMs,
    signature: "",
    signingKeyId: signingKey.keyId,
    recordSource: request.recordSource ?? "SERVER_SIDE_ADAPTER_ASSERTION",
    recordedByUserId: request.recordedByUserId,
    createdAt: createdAt.toISOString(),
  };

  // Sign every exported receipt field (except the database-local primary key).
  const signature = await signPayload(
    canonicalEvidenceReceiptPayload(unsignedReceipt),
    new Uint8Array(signingKey.privateKey),
  );

  const storedReceipt = await prisma.$transaction(async (transaction) => {
    const receipt = await transaction.evidenceReceipt.create({
      data: {
        receiptId,
        decisionId: request.decisionId,
        passportId: decision.passport.id,
        policyHash: decision.passport.policyVersion,
        capability: request.capability,
        resource: request.resource,
        requestFingerprint,
        requestMethod: request.request.method,
        requestPath: request.request.path,
        modelId: request.model?.id,
        modelProvider: request.model?.provider,
        modelConfigHash,
        resultArtifactHash,
        resultSize: request.result?.size,
        approvalId: request.approvalId,
        outcome: request.outcome,
        outcomeReason: request.outcomeReason,
        errorCode: request.errorCode,
        costCurrency: request.cost?.currency,
        costAmount: request.cost?.amount,
        startedAt: request.startedAt,
        completedAt: request.completedAt,
        durationMs,
        signingKeyId: signingKey.id,
        signature,
        recordSource: unsignedReceipt.recordSource,
        recordedByUserId: unsignedReceipt.recordedByUserId,
        createdAt,
      },
    });

    if (decision.grantType === 'COUNT_LIMITED' && decision.grantRemainingUses !== null) {
      const useDecrement = await transaction.policyDecision.updateMany({
        where: { id: decision.id, grantRemainingUses: { gt: 0 } },
        data: { grantRemainingUses: { decrement: 1 } },
      });
      if (useDecrement.count !== 1) {
        throw new Error('COUNT_LIMITED execution grant has no remaining uses.');
      }
    }

    return receipt;
  });

  // Return receipt
  return {
    id: storedReceipt.id,
    receiptId,
    decisionId: request.decisionId,
    passportJti: request.passportJti,
    policyHash: decision.passport.policyVersion,
    capability: request.capability,
    resource: request.resource,
    requestFingerprint,
    requestMethod: request.request.method,
    requestPath: request.request.path,
    modelId: request.model?.id,
    modelProvider: request.model?.provider,
    modelConfigHash,
    resultArtifactHash,
    resultSize: request.result?.size,
    approvalId: request.approvalId,
    outcome: request.outcome,
    outcomeReason: request.outcomeReason,
    errorCode: request.errorCode,
    cost: request.cost,
    startedAt: request.startedAt.toISOString(),
    completedAt: request.completedAt.toISOString(),
    durationMs,
    signature,
    signingKeyId: signingKey.keyId,
    recordSource: unsignedReceipt.recordSource,
    recordedByUserId: unsignedReceipt.recordedByUserId,
    createdAt: storedReceipt.createdAt.toISOString(),
  };
}

/**
 * Generate request fingerprint (SHA-256)
 * 
 * Excludes:
 * - Authorization headers
 * - API keys
 * - Secrets
 * - Full request bodies (only include size and type)
 */
async function generateRequestFingerprint(request: {
  method: string;
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
}): Promise<string> {
  const bodyString = request.body === undefined || request.body === null
    ? undefined
    : typeof request.body === 'string'
      ? request.body
      : JSON.stringify(request.body);
  if (bodyString === undefined && request.body !== undefined && request.body !== null) {
    throw new Error('Evidence request body cannot be serialized as JSON.');
  }
  if (bodyString && Buffer.byteLength(bodyString, 'utf8') > MAX_REQUEST_FINGERPRINT_INPUT_BYTES) {
    throw new Error('Evidence request body exceeds the configured fingerprinting limit.');
  }

  // Filter headers (exclude sensitive ones)
  const safeHeaders: Record<string, string> = {};
  if (request.headers) {
    for (const [key, value] of Object.entries(request.headers)) {
      const lowerKey = key.toLowerCase();

      // Skip sensitive headers
      if (
        lowerKey.includes('authorization') ||
        lowerKey.includes('cookie') ||
        lowerKey.includes('token') ||
        lowerKey.includes('key') ||
        lowerKey.includes('secret')
      ) {
        continue;
      }

      safeHeaders[key] = value;
    }
  }

  // Create fingerprint data
  const fingerprintData = {
    method: request.method,
    path: request.path,
    headers: safeHeaders,
    bodyType: bodyString === undefined ? 'none' : typeof request.body,
    bodySize: bodyString === undefined ? 0 : Buffer.byteLength(bodyString, 'utf8'),
  };

  const fingerprintString = JSON.stringify(fingerprintData, Object.keys(fingerprintData).sort());
  return sha256(fingerprintString);
}

/**
 * Verify the signature math using a supplied public key. This does not establish
 * that the key belongs to SkillOS or prove that the reported action occurred.
 */
export async function verifyReceiptSignature(
  receipt: EvidenceReceipt,
  publicKey: Uint8Array
): Promise<boolean> {
  return verifyEvidenceReceiptSignature(receipt, publicKey);
}

/**
 * Export receipts for external verification
 * 
 * Returns portable JSON format with all verification data
 */
export async function exportReceipts(
  passportJti: string,
  startDate?: Date,
  endDate?: Date
): Promise<{
  passport: { jti: string; purpose: string };
  receipts: EvidenceReceipt[];
  publicKeys: Record<string, string>;
  exportedAt: string;
}> {
  const where: any = {
    passport: { jti: passportJti },
  };

  if (startDate) {
    where.startedAt = { gte: startDate };
  }

  if (endDate) {
    where.completedAt = { lte: endDate };
  }

  const receipts = await prisma.evidenceReceipt.findMany({
    where,
    include: {
      passport: {
        select: { jti: true, purpose: true },
      },
      signingKey: {
        select: { keyId: true, publicKey: true },
      },
    },
    orderBy: { startedAt: 'asc' },
  });

  // Collect unique signing keys
  const publicKeys: Record<string, string> = {};
  for (const receipt of receipts) {
    if (!publicKeys[receipt.signingKey.keyId]) {
      publicKeys[receipt.signingKey.keyId] = receipt.signingKey.publicKey.toString('hex');
    }
  }

  return {
    passport: receipts[0]?.passport || { jti: passportJti, purpose: 'unknown' },
    receipts: receipts.map(r => ({
      id: r.id,
      receiptId: r.receiptId,
      decisionId: r.decisionId,
      passportJti: r.passport.jti,
      policyHash: r.policyHash,
      capability: r.capability,
      resource: r.resource,
      requestFingerprint: r.requestFingerprint,
      requestMethod: r.requestMethod ?? undefined,
      requestPath: r.requestPath ?? undefined,
      modelId: r.modelId ?? undefined,
      modelProvider: r.modelProvider ?? undefined,
      modelConfigHash: r.modelConfigHash ?? undefined,
      resultArtifactHash: r.resultArtifactHash ?? undefined,
      resultSize: r.resultSize ?? undefined,
      approvalId: r.approvalId ?? undefined,
      outcome: r.outcome as ExecutionOutcome,
      outcomeReason: r.outcomeReason ?? undefined,
      errorCode: r.errorCode ?? undefined,
      cost: r.costCurrency !== null && r.costAmount !== null
        ? { currency: r.costCurrency, amount: r.costAmount }
        : undefined,
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt.toISOString(),
      durationMs: r.durationMs ?? undefined,
      signature: r.signature,
      signingKeyId: r.signingKey.keyId,
      recordSource: r.recordSource as EvidenceReceipt["recordSource"],
      recordedByUserId: r.recordedByUserId ?? undefined,
      createdAt: r.createdAt.toISOString(),
    })),
    publicKeys,
    exportedAt: new Date().toISOString(),
  };
}

/**
 * Calculate cost summary for receipts
 */
export async function calculateCostSummary(
  passportJti: string,
  currency: string = 'USD'
): Promise<{
  totalCost: string;
  currency: string;
  receiptCount: number;
  byProvider: Record<string, { count: number; cost: string }>;
}> {
  const receipts = await prisma.evidenceReceipt.findMany({
    where: {
      passport: { jti: passportJti },
      costCurrency: currency,
      outcome: 'COMPLETED',
    },
    select: {
      costAmount: true,
      modelProvider: true,
    },
  });

  let totalCost = 0;
  const byProvider: Record<string, { count: number; cost: number }> = {};

  for (const receipt of receipts) {
    const cost = receipt.costAmount ? parseFloat(receipt.costAmount) : 0;
    totalCost += cost;

    const provider = receipt.modelProvider || 'unknown';
    if (!byProvider[provider]) {
      byProvider[provider] = { count: 0, cost: 0 };
    }
    byProvider[provider].count++;
    byProvider[provider].cost += cost;
  }

  return {
    totalCost: totalCost.toFixed(2),
    currency,
    receiptCount: receipts.length,
    byProvider: Object.fromEntries(
      Object.entries(byProvider).map(([provider, data]) => [
        provider,
        { count: data.count, cost: data.cost.toFixed(2) },
      ])
    ),
  };
}
