/**
 * RFC 9591 FROST threshold signing over Ed25519.
 *
 * The historical module name is retained for import compatibility. FROST is
 * classical Schnorr threshold cryptography, not post-quantum cryptography.
 * An optional ML-DSA-65 notary attestation is a separate signature and must be
 * verified against a public key supplied from a trusted registry.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { ed25519_FROST } from "@noble/curves/ed25519.js";
import type {
  FrostPublic,
  FrostSecret,
  GenNonce,
  NonceCommitments,
} from "@noble/curves/abstract/frost.js";
import { bytesToHex, hexToBytes } from "@noble/curves/utils.js";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

export const FROST_CIPHERSUITE = "FROST-ED25519-SHA512-v1" as const;
export const MAX_THRESHOLD_PARTICIPANTS = 64;
const MAX_GROUP_ID_BYTES = 128;
const MAX_PAYLOAD_BYTES = 1_048_576;

export interface ThresholdKeyShare {
  participantId: string;
  shareIndex: number;
  identifierHex: string;
  /** Secret scalar share. Keep in the participant's secret store; never log it. */
  secretShareHex: string;
  publicShareHex: string;
  groupPublicKeyHex: string;
  threshold: number;
  totalParticipants: number;
}

export interface ThresholdGroupConfig {
  groupId: string;
  ciphersuite: typeof FROST_CIPHERSUITE;
  threshold: number;
  totalParticipants: number;
  groupPublicKeyHex: string;
  /** FROST VSS commitments; element zero is the group public key. */
  publicCommitmentsHex: string[];
  participantPublicKeys: {
    participantId: string;
    shareIndex: number;
    identifierHex: string;
    /** FROST verifying share, not the participant's identity key. */
    publicKeyHex: string;
  }[];
}

export interface ThresholdSigningCommitment {
  participantId: string;
  shareIndex: number;
  identifierHex: string;
  hidingCommitmentHex: string;
  bindingCommitmentHex: string;
}

export interface ThresholdSigningState {
  readonly commitment: Readonly<ThresholdSigningCommitment>;
}

export interface ThresholdPartialSignature {
  participantId: string;
  shareIndex: number;
  payloadHash: string;
  partialSigHex: string;
}

export interface AggregatedThresholdSignature {
  groupId: string;
  payloadHash: string;
  thresholdSignatureHex: string;
  participatingIndices: number[];
  participatingParticipantIds: string[];
  aggregatedAt: number;
  /** Needed to prove that the aggregate contains t valid participant shares. */
  signingTranscript: {
    commitments: ThresholdSigningCommitment[];
    partialSignatures: ThresholdPartialSignature[];
  };
  pqcAttestation?: {
    signatureHex: string;
    publicKeyHex: string;
    algorithm: "ML-DSA-65";
  };
}

export interface ThresholdVerificationResult {
  valid: boolean;
  assurance?: "CLASSICAL_THRESHOLD" | "CLASSICAL_THRESHOLD_WITH_TRUSTED_PQC_ATTESTATION";
  reason?: string;
}

interface PendingNonceState {
  groupId: string;
  participantId: string;
  nonces: GenNonce["nonces"];
}

const pendingNonces = new WeakMap<ThresholdSigningState, PendingNonceState>();

function assertGroupId(groupId: string): void {
  if (typeof groupId !== "string" || !groupId.trim() || Buffer.byteLength(groupId, "utf8") > MAX_GROUP_ID_BYTES) {
    throw new TypeError(`groupId must contain 1 to ${MAX_GROUP_ID_BYTES} UTF-8 bytes.`);
  }
}

function assertParticipantId(participantId: string): void {
  if (typeof participantId !== "string" || !participantId.trim() || Buffer.byteLength(participantId, "utf8") > MAX_GROUP_ID_BYTES) {
    throw new TypeError(`participantId must contain 1 to ${MAX_GROUP_ID_BYTES} UTF-8 bytes.`);
  }
}

function assertThreshold(threshold: number, totalParticipants: number): void {
  if (
    !Number.isSafeInteger(totalParticipants) ||
    totalParticipants < 1 ||
    totalParticipants > MAX_THRESHOLD_PARTICIPANTS ||
    !Number.isSafeInteger(threshold) ||
    threshold < 1 ||
    threshold > totalParticipants
  ) {
    throw new RangeError(`Threshold counts must satisfy 1 <= threshold <= participants <= ${MAX_THRESHOLD_PARTICIPANTS}.`);
  }
}

function parseHex(value: string, label: string, expectedBytes?: number): Uint8Array {
  if (typeof value !== "string" || !/^(?:[0-9a-f]{2})+$/i.test(value)) {
    throw new TypeError(`${label} must be non-empty even-length hexadecimal.`);
  }
  const bytes = hexToBytes(value);
  if (expectedBytes !== undefined && bytes.length !== expectedBytes) {
    throw new RangeError(`${label} must be ${expectedBytes} bytes.`);
  }
  return bytes;
}

function equalHex(left: string, right: string): boolean {
  try {
    const leftBytes = parseHex(left, "left value");
    const rightBytes = parseHex(right, "right value");
    return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
  } catch {
    return false;
  }
}

export function deriveThresholdParticipantIdentifier(groupId: string, participantId: string): string {
  assertGroupId(groupId);
  assertParticipantId(participantId);
  return ed25519_FROST.Identifier.derive(JSON.stringify({
    context: "SKILLOS-FROST-PARTICIPANT-ID-V1",
    groupId,
    participantId,
  }));
}

function canonicalThresholdMessage(groupId: string, payload: string): Uint8Array {
  assertGroupId(groupId);
  if (typeof payload !== "string" || Buffer.byteLength(payload, "utf8") > MAX_PAYLOAD_BYTES) {
    throw new RangeError(`payload must be a string no larger than ${MAX_PAYLOAD_BYTES} UTF-8 bytes.`);
  }
  return new TextEncoder().encode(JSON.stringify({
    context: "SKILLOS-THRESHOLD-FROST-V1",
    ciphersuite: FROST_CIPHERSUITE,
    groupId,
    payload,
  }));
}

function getPayloadHash(groupId: string, payload: string): string {
  return createHash("sha256").update(canonicalThresholdMessage(groupId, payload)).digest("hex");
}

function assertParticipantSet(participants: ThresholdGroupConfig["participantPublicKeys"], totalParticipants: number): void {
  if (!Array.isArray(participants) || participants.length !== totalParticipants) {
    throw new TypeError("Participant public keys must contain exactly totalParticipants entries.");
  }
  const participantIds = new Set<string>();
  const identifiers = new Set<string>();
  const indices = new Set<number>();
  for (const participant of participants) {
    assertParticipantId(participant.participantId);
    parseHex(participant.publicKeyHex, "participant verifying share", 32);
    parseHex(participant.identifierHex, "FROST identifier", 32);
    if (
      !Number.isSafeInteger(participant.shareIndex) ||
      participant.shareIndex < 1 ||
      participant.shareIndex > totalParticipants ||
      participantIds.has(participant.participantId) ||
      identifiers.has(participant.identifierHex) ||
      indices.has(participant.shareIndex)
    ) {
      throw new TypeError("Participant ids, FROST identifiers, and share indices must be unique and in range.");
    }
    participantIds.add(participant.participantId);
    identifiers.add(participant.identifierHex);
    indices.add(participant.shareIndex);
  }
}

function toFrostPublic(config: ThresholdGroupConfig): FrostPublic {
  assertGroupId(config.groupId);
  assertThreshold(config.threshold, config.totalParticipants);
  if (config.ciphersuite !== FROST_CIPHERSUITE) throw new TypeError("Unsupported FROST ciphersuite.");
  if (!Array.isArray(config.publicCommitmentsHex) || config.publicCommitmentsHex.length !== config.threshold) {
    throw new TypeError("FROST public commitments must contain exactly threshold entries.");
  }
  const commitments = config.publicCommitmentsHex.map((entry) => new Uint8Array(parseHex(entry, "FROST public commitment", 32)));
  const groupPublicKey = new Uint8Array(parseHex(config.groupPublicKeyHex, "group public key", 32));
  if (!timingSafeEqual(commitments[0]!, groupPublicKey)) {
    throw new TypeError("groupPublicKeyHex must equal the first FROST public commitment.");
  }
  assertParticipantSet(config.participantPublicKeys, config.totalParticipants);
  const verifyingShares: FrostPublic["verifyingShares"] = Object.create(null) as FrostPublic["verifyingShares"];
  for (const participant of config.participantPublicKeys) {
    const expectedIdentifier = deriveThresholdParticipantIdentifier(config.groupId, participant.participantId);
    if (expectedIdentifier !== participant.identifierHex) {
      throw new TypeError(`FROST identifier does not match participant ${participant.participantId}.`);
    }
    verifyingShares[participant.identifierHex] = new Uint8Array(parseHex(participant.publicKeyHex, "participant verifying share", 32));
  }
  return {
    signers: { min: config.threshold, max: config.totalParticipants },
    commitments,
    verifyingShares,
  };
}

function getParticipant(
  config: ThresholdGroupConfig,
  participantId: string,
): ThresholdGroupConfig["participantPublicKeys"][number] {
  const participant = config.participantPublicKeys.find((item) => item.participantId === participantId);
  if (!participant) throw new TypeError(`Participant ${participantId} is not in the threshold group.`);
  return participant;
}

function toFrostSecret(share: ThresholdKeyShare, config: ThresholdGroupConfig): FrostSecret {
  const participant = getParticipant(config, share.participantId);
  if (
    participant.shareIndex !== share.shareIndex ||
    participant.identifierHex !== share.identifierHex ||
    share.groupPublicKeyHex !== config.groupPublicKeyHex ||
    share.threshold !== config.threshold ||
    share.totalParticipants !== config.totalParticipants
  ) {
    throw new TypeError("Threshold key share does not match the configured participant and group.");
  }
  const secret: FrostSecret = {
    identifier: participant.identifierHex,
    signingShare: new Uint8Array(parseHex(share.secretShareHex, "secret signing share", 32)),
  };
  ed25519_FROST.validateSecret(secret, toFrostPublic(config));
  return secret;
}

function toFrostCommitments(
  config: ThresholdGroupConfig,
  commitments: readonly ThresholdSigningCommitment[],
): NonceCommitments[] {
  if (
    !Array.isArray(commitments) ||
    commitments.length < config.threshold ||
    commitments.length > config.totalParticipants
  ) {
    throw new RangeError("Signing commitments must contain at least threshold and no more than totalParticipants entries.");
  }
  const knownParticipants = new Map(config.participantPublicKeys.map((participant) => [participant.participantId, participant]));
  const seenIds = new Set<string>();
  const seenIndices = new Set<number>();
  const seenIdentifiers = new Set<string>();
  return commitments.map((commitment) => {
    const participant = knownParticipants.get(commitment.participantId);
    if (
      !participant ||
      participant.shareIndex !== commitment.shareIndex ||
      participant.identifierHex !== commitment.identifierHex ||
      seenIds.has(commitment.participantId) ||
      seenIndices.has(commitment.shareIndex) ||
      seenIdentifiers.has(commitment.identifierHex)
    ) {
      throw new TypeError("Signing commitments must come from distinct configured participants.");
    }
    seenIds.add(commitment.participantId);
    seenIndices.add(commitment.shareIndex);
    seenIdentifiers.add(commitment.identifierHex);
    return {
      identifier: commitment.identifierHex,
      hiding: new Uint8Array(parseHex(commitment.hidingCommitmentHex, "hiding nonce commitment", 32)),
      binding: new Uint8Array(parseHex(commitment.bindingCommitmentHex, "binding nonce commitment", 32)),
    };
  });
}

/**
 * Creates genuine RFC 9591 shares using the standardized trusted-dealer setup.
 * The caller receives every private share, so use only for controlled offline
 * setup or tests. Distributed deployments must use the DKG participant flow.
 */
export function generateThresholdKeyShares(params: {
  groupId: string;
  threshold: number;
  totalParticipants: number;
}): { config: ThresholdGroupConfig; shares: ThresholdKeyShare[] } {
  const { groupId, threshold, totalParticipants } = params;
  assertGroupId(groupId);
  assertThreshold(threshold, totalParticipants);
  const participantIds = Array.from({ length: totalParticipants }, (_, index) => `participant_node_${index + 1}`);
  const identifiers = participantIds.map((participantId) => deriveThresholdParticipantIdentifier(groupId, participantId));
  const dealer = ed25519_FROST.trustedDealer(
    { min: threshold, max: totalParticipants },
    identifiers,
  );
  const config = createThresholdGroupConfig(groupId, participantIds, dealer.public);
  const shares = participantIds.map((participantId, index) => {
    const identifierHex = identifiers[index]!;
    const secret = dealer.secretShares[identifierHex];
    const participant = config.participantPublicKeys[index]!;
    if (!secret) throw new Error("FROST trusted dealer omitted a participant share.");
    return {
      participantId,
      shareIndex: participant.shareIndex,
      identifierHex,
      secretShareHex: bytesToHex(secret.signingShare),
      publicShareHex: participant.publicKeyHex,
      groupPublicKeyHex: config.groupPublicKeyHex,
      threshold,
      totalParticipants,
    };
  });
  return { config, shares };
}

/** Converts an authenticated FROST DKG public package into the verifier config. */
export function createThresholdGroupConfig(
  groupId: string,
  participantIds: readonly string[],
  frostPublic: FrostPublic,
): ThresholdGroupConfig {
  assertGroupId(groupId);
  if (!Array.isArray(participantIds) || participantIds.length !== frostPublic.signers.max) {
    throw new TypeError("Participant ids must match the FROST group size.");
  }
  assertThreshold(frostPublic.signers.min, frostPublic.signers.max);
  const seen = new Set<string>();
  const participantPublicKeys = participantIds.map((participantId, index) => {
    assertParticipantId(participantId);
    if (seen.has(participantId)) throw new TypeError("Participant ids must be unique.");
    seen.add(participantId);
    const identifierHex = deriveThresholdParticipantIdentifier(groupId, participantId);
    const publicShare = frostPublic.verifyingShares[identifierHex];
    if (!publicShare) throw new TypeError(`FROST DKG public package is missing participant ${participantId}.`);
    return {
      participantId,
      shareIndex: index + 1,
      identifierHex,
      publicKeyHex: bytesToHex(publicShare),
    };
  });
  const publicCommitmentsHex = frostPublic.commitments.map((commitment) => bytesToHex(commitment));
  if (publicCommitmentsHex.length !== frostPublic.signers.min) {
    throw new TypeError("FROST DKG public package has an invalid commitment count.");
  }
  return {
    groupId,
    ciphersuite: FROST_CIPHERSUITE,
    threshold: frostPublic.signers.min,
    totalParticipants: frostPublic.signers.max,
    groupPublicKeyHex: publicCommitmentsHex[0]!,
    publicCommitmentsHex,
    participantPublicKeys,
  };
}

/** Creates one-time RFC 9591 hiding/binding commitments for a participant. */
export function createThresholdSigningCommitment(params: {
  config: ThresholdGroupConfig;
  share: ThresholdKeyShare;
}): { state: ThresholdSigningState; commitment: ThresholdSigningCommitment } {
  const { config, share } = params;
  const secret = toFrostSecret(share, config);
  const noncePackage = ed25519_FROST.commit(secret);
  const participant = getParticipant(config, share.participantId);
  const commitment: ThresholdSigningCommitment = Object.freeze({
    participantId: share.participantId,
    shareIndex: share.shareIndex,
    identifierHex: participant.identifierHex,
    hidingCommitmentHex: bytesToHex(noncePackage.commitments.hiding),
    bindingCommitmentHex: bytesToHex(noncePackage.commitments.binding),
  });
  const state: ThresholdSigningState = Object.freeze({ commitment });
  pendingNonces.set(state, {
    groupId: config.groupId,
    participantId: share.participantId,
    nonces: noncePackage.nonces,
  });
  return { state, commitment };
}

/** Consumes the local one-time nonce and creates a real FROST signature share. */
export function createPartialThresholdSignature(params: {
  config: ThresholdGroupConfig;
  share: ThresholdKeyShare;
  state: ThresholdSigningState;
  payload: string;
  commitments: readonly ThresholdSigningCommitment[];
}): ThresholdPartialSignature {
  const { config, share, state, payload, commitments } = params;
  const pending = pendingNonces.get(state);
  if (!pending) throw new TypeError("FROST signing state is unknown, expired, or already consumed.");
  if (pending.groupId !== config.groupId || pending.participantId !== share.participantId) {
    throw new TypeError("FROST signing state does not belong to this participant and group.");
  }
  if (!commitments.some((commitment) => commitment.participantId === share.participantId)) {
    throw new TypeError("The signing commitment list must include this participant.");
  }
  pendingNonces.delete(state);
  const secret = toFrostSecret(share, config);
  const frostPublic = toFrostPublic(config);
  const frostCommitments = toFrostCommitments(config, commitments);
  const message = canonicalThresholdMessage(config.groupId, payload);
  const partialSig = ed25519_FROST.signShare(secret, frostPublic, pending.nonces, frostCommitments, message);
  return {
    participantId: share.participantId,
    shareIndex: share.shareIndex,
    payloadHash: getPayloadHash(config.groupId, payload),
    partialSigHex: bytesToHex(partialSig),
  };
}

/** Verifies every participant share before aggregating the RFC 9591 signature. */
export async function aggregateThresholdSignatures(params: {
  config: ThresholdGroupConfig;
  payload: string;
  commitments: readonly ThresholdSigningCommitment[];
  partialSignatures: readonly ThresholdPartialSignature[];
  pqcAttestationSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<AggregatedThresholdSignature> {
  const { config, payload, commitments, partialSignatures, pqcAttestationSigner } = params;
  const frostPublic = toFrostPublic(config);
  const frostCommitments = toFrostCommitments(config, commitments);
  if (partialSignatures.length < config.threshold || partialSignatures.length !== commitments.length) {
    throw new RangeError("A threshold of distinct signature shares matching the commitment list is required.");
  }
  const message = canonicalThresholdMessage(config.groupId, payload);
  const payloadHash = getPayloadHash(config.groupId, payload);
  const byParticipant = new Map(partialSignatures.map((partial) => [partial.participantId, partial]));
  if (byParticipant.size !== partialSignatures.length) throw new TypeError("Duplicate participant signature share.");
  const signatureShares: Record<string, Uint8Array> = Object.create(null) as Record<string, Uint8Array>;
  const participatingIndices: number[] = [];
  const participatingParticipantIds: string[] = [];

  for (const commitment of commitments) {
    const partial = byParticipant.get(commitment.participantId);
    const participant = getParticipant(config, commitment.participantId);
    if (
      !partial ||
      partial.shareIndex !== participant.shareIndex ||
      partial.payloadHash !== payloadHash
    ) {
      throw new TypeError("Signature share does not match its participant, commitment, or payload.");
    }
    const partialBytes = parseHex(partial.partialSigHex, "FROST signature share", 32);
    if (!ed25519_FROST.verifyShare(frostPublic, frostCommitments, message, participant.identifierHex, partialBytes)) {
      throw new TypeError(`Invalid FROST signature share from ${participant.participantId}.`);
    }
    signatureShares[participant.identifierHex] = partialBytes;
    participatingIndices.push(participant.shareIndex);
    participatingParticipantIds.push(participant.participantId);
  }

  const aggregate = ed25519_FROST.aggregate(frostPublic, frostCommitments, message, signatureShares);
  if (!ed25519_FROST.verify(aggregate, message, frostPublic.commitments[0]!)) {
    throw new Error("FROST aggregation did not produce a valid group signature.");
  }

  let pqcAttestation: AggregatedThresholdSignature["pqcAttestation"];
  if (pqcAttestationSigner) {
    parseHex(pqcAttestationSigner.publicKeyHex, "ML-DSA-65 public key");
    const attestationMessage = `${config.groupId}:${payloadHash}:${bytesToHex(aggregate)}`;
    const signatureHex = await signMLDSA(attestationMessage, pqcAttestationSigner.privateKeyHex, "ML-DSA-65");
    if (!await verifyMLDSA(attestationMessage, signatureHex, pqcAttestationSigner.publicKeyHex, "ML-DSA-65")) {
      throw new TypeError("ML-DSA attestation private and public keys do not match.");
    }
    pqcAttestation = {
      signatureHex,
      publicKeyHex: pqcAttestationSigner.publicKeyHex,
      algorithm: "ML-DSA-65",
    };
  }

  return {
    groupId: config.groupId,
    payloadHash,
    thresholdSignatureHex: bytesToHex(aggregate),
    participatingIndices: participatingIndices.sort((left, right) => left - right),
    participatingParticipantIds: participatingParticipantIds.sort(),
    aggregatedAt: Date.now(),
    signingTranscript: {
      commitments: commitments.map((entry) => ({ ...entry })),
      partialSignatures: partialSignatures.map((entry) => ({ ...entry })),
    },
    pqcAttestation,
  };
}

/** Verifies the aggregate and its t-of-n transcript against the supplied group config. */
export async function verifyThresholdSignature(params: {
  config: ThresholdGroupConfig;
  payload: string;
  signature: AggregatedThresholdSignature;
  trustedPqcAttestationPublicKeyHex?: string;
}): Promise<ThresholdVerificationResult> {
  try {
    const { config, payload, signature, trustedPqcAttestationPublicKeyHex } = params;
    const frostPublic = toFrostPublic(config);
    if (signature.groupId !== config.groupId) return { valid: false, reason: "Group id does not match the trusted group config." };
    const expectedPayloadHash = getPayloadHash(config.groupId, payload);
    if (signature.payloadHash !== expectedPayloadHash) return { valid: false, reason: "Payload hash does not match the signed payload." };
    if (!signature.signingTranscript) return { valid: false, reason: "Cryptographic signing transcript is required." };
    const commitments = toFrostCommitments(config, signature.signingTranscript.commitments);
    const shares = signature.signingTranscript.partialSignatures;
    if (shares.length < config.threshold || shares.length !== commitments.length) {
      return { valid: false, reason: "Insufficient or mismatched signature shares." };
    }
    const message = canonicalThresholdMessage(config.groupId, payload);
    const sharesByParticipant = new Map(shares.map((share) => [share.participantId, share]));
    if (sharesByParticipant.size !== shares.length) return { valid: false, reason: "Duplicate participant signature share." };
    const signatures: Record<string, Uint8Array> = Object.create(null) as Record<string, Uint8Array>;
    const expectedIndices: number[] = [];
    const expectedParticipantIds: string[] = [];
    const expectedPayloadHashForTranscript = getPayloadHash(config.groupId, payload);

    for (const commitment of signature.signingTranscript.commitments) {
      const participant = getParticipant(config, commitment.participantId);
      const partial = sharesByParticipant.get(commitment.participantId);
      if (!partial || partial.shareIndex !== participant.shareIndex || partial.payloadHash !== expectedPayloadHashForTranscript) {
        return { valid: false, reason: "Signature share does not match the participant, commitment, or payload." };
      }
      const partialBytes = parseHex(partial.partialSigHex, "FROST signature share", 32);
      if (!ed25519_FROST.verifyShare(frostPublic, commitments, message, participant.identifierHex, partialBytes)) {
        return { valid: false, reason: `Invalid FROST signature share from ${participant.participantId}.` };
      }
      signatures[participant.identifierHex] = partialBytes;
      expectedIndices.push(participant.shareIndex);
      expectedParticipantIds.push(participant.participantId);
    }
    const canonicalAggregate = ed25519_FROST.aggregate(frostPublic, commitments, message, signatures);
    const suppliedAggregate = parseHex(signature.thresholdSignatureHex, "FROST aggregate signature", 64);
    if (!timingSafeEqual(canonicalAggregate, suppliedAggregate)) {
      return { valid: false, reason: "Aggregate signature does not match verified participant shares." };
    }
    if (!ed25519_FROST.verify(suppliedAggregate, message, frostPublic.commitments[0]!)) {
      return { valid: false, reason: "Invalid FROST group signature." };
    }
    const sortedIndices = expectedIndices.sort((left, right) => left - right);
    const sortedParticipantIds = expectedParticipantIds.sort();
    if (
      signature.participatingIndices.length !== sortedIndices.length ||
      signature.participatingIndices.some((index, position) => index !== sortedIndices[position]) ||
      signature.participatingParticipantIds.length !== sortedParticipantIds.length ||
      signature.participatingParticipantIds.some((participantId, position) => participantId !== sortedParticipantIds[position])
    ) {
      return { valid: false, reason: "Participant metadata does not match the verified signing transcript." };
    }

    if (signature.pqcAttestation) {
      if (
        signature.pqcAttestation.algorithm !== "ML-DSA-65" ||
        typeof signature.pqcAttestation.signatureHex !== "string" ||
        typeof signature.pqcAttestation.publicKeyHex !== "string"
      ) {
        return { valid: false, reason: "ML-DSA attestation metadata is malformed or unsupported." };
      }
      if (!trustedPqcAttestationPublicKeyHex) {
        return { valid: false, reason: "A trusted ML-DSA notary key is required to verify the included PQC attestation." };
      }
      if (!equalHex(signature.pqcAttestation.publicKeyHex, trustedPqcAttestationPublicKeyHex)) {
        return { valid: false, reason: "ML-DSA attestation key does not match the trusted notary key." };
      }
      const attestationMessage = `${config.groupId}:${expectedPayloadHash}:${bytesToHex(suppliedAggregate)}`;
      const attestationValid = await verifyMLDSA(
        attestationMessage,
        signature.pqcAttestation.signatureHex,
        trustedPqcAttestationPublicKeyHex,
        "ML-DSA-65",
      );
      if (!attestationValid) return { valid: false, reason: "Invalid ML-DSA notary attestation." };
      return { valid: true, assurance: "CLASSICAL_THRESHOLD_WITH_TRUSTED_PQC_ATTESTATION" };
    }

    return { valid: true, assurance: "CLASSICAL_THRESHOLD" };
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof Error ? `Invalid threshold signature evidence: ${error.message}` : "Invalid threshold signature evidence.",
    };
  }
}
