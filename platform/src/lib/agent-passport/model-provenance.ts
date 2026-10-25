/**
 * Model provenance verification.
 *
 * Independent provider manifests, trusted provider keys, and checkpoint
 * evidence are not configured. These APIs therefore fail closed: a locally
 * signed receipt is not treated as proof of provider identity, model weights,
 * training lineage, or a watermark.
 */

import { createPublicKey, verify as verifyNodeSignature } from "node:crypto";

export interface ModelLineageManifest {
  modelId: string;
  provider: string;
  checkpointDigest: string;
  trainingDatasetDigest: string;
  watermarkKeyId?: string;
  certifiedAt: number;
  certifier: string;
  signature: string;
  /** Public key metadata can check a receipt's integrity, not signer trust. */
  signingKeyId?: string;
  signingPublicKeyHex?: string;
}

export interface ModelVerificationResult {
  verified: boolean;
  modelId: string;
  lineageValid: boolean;
  watermarkVerified: boolean;
  reason?: string;
}

const MODEL_PROVENANCE_UNAVAILABLE_REASON =
  "Independent provider manifests and trusted verification keys are not configured; model provenance cannot be verified.";
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function serializeModelManifestForSignature(
  manifest: Pick<
    ModelLineageManifest,
    "modelId" | "provider" | "checkpointDigest" | "trainingDatasetDigest" | "certifiedAt" | "signingKeyId"
  >,
): string {
  return `${manifest.modelId}:${manifest.provider}:${manifest.checkpointDigest}:${manifest.trainingDatasetDigest}:${manifest.certifiedAt}:${manifest.signingKeyId ?? ""}`;
}

/**
 * Checks whether a manifest's fields match its embedded Ed25519 public key.
 * This proves internal signature integrity only; it does not establish that
 * the key belongs to the named provider or that the model claims are true.
 */
export function verifyModelManifestSignature(manifest: ModelLineageManifest): boolean {
  if (
    !manifest.signingKeyId ||
    !manifest.signingPublicKeyHex ||
    !/^[0-9a-f]{64}$/i.test(manifest.signingPublicKeyHex) ||
    !/^[0-9a-f]{128}$/i.test(manifest.signature)
  ) {
    return false;
  }

  try {
    const publicKey = createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(manifest.signingPublicKeyHex, "hex")]),
      format: "der",
      type: "spki",
    });
    return verifyNodeSignature(
      null,
      Buffer.from(serializeModelManifestForSignature(manifest), "utf8"),
      publicKey,
      Buffer.from(manifest.signature, "hex"),
    );
  } catch {
    return false;
  }
}

/** Returns an unavailable result until independent provider evidence is configured. */
export function verifyModelProvenance(params: {
  modelId: string;
  expectedProvider?: string;
  claimedCheckpointDigest?: string;
}): ModelVerificationResult {
  return {
    verified: false,
    modelId: params.modelId,
    lineageValid: false,
    watermarkVerified: false,
    reason: MODEL_PROVENANCE_UNAVAILABLE_REASON,
  };
}

/**
 * Kept for API compatibility. A platform-generated signature over caller
 * supplied metadata is self-attestation, not independent model certification.
 */
export async function certifyCustomModel(
  _doc: Omit<ModelLineageManifest, "certifiedAt" | "signature">,
): Promise<ModelLineageManifest> {
  throw new Error(MODEL_PROVENANCE_UNAVAILABLE_REASON);
}

/** No independently verified provider manifests are currently configured. */
export function listCertifiedModels(): ModelLineageManifest[] {
  return [];
}

export interface ModelProvanceBatchCheckpoint {
  batchId: string;
  modelCount: number;
  modelIds: string[];
  merkleRoot: string;
  merkleHashAlgorithm: "sha3-256" | "shake256";
  casUri: string;
  casDigest: string;
  anchoredAt: number;
  signingKeyId: string;
  signature: string;
}

/**
 * Kept for API compatibility. Batch creation is disabled until every model
 * has independently verified provenance and the checkpoint signer is trusted.
 * It deliberately performs no key access and writes nothing to CAS.
 */
export async function batchAnchorCertifications(
  _modelIds: string[],
  _options?: {
    merkleHashAlgorithm?: "sha3-256" | "shake256";
    cloudPush?: boolean;
  },
): Promise<ModelProvanceBatchCheckpoint> {
  throw new Error(MODEL_PROVENANCE_UNAVAILABLE_REASON);
}

/** Never validates an unsigned or locally asserted checkpoint as trusted. */
export async function verifyModelBatchCheckpoint(
  _checkpoint: ModelProvanceBatchCheckpoint,
): Promise<{ valid: boolean; reason?: string }> {
  return { valid: false, reason: MODEL_PROVENANCE_UNAVAILABLE_REASON };
}
