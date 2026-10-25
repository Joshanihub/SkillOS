/**
 * Participant-local FROST distributed key generation (RFC 9591 DKG API).
 *
 * Each participant keeps its polynomial coefficients and final signing share
 * in its own runtime. Round-two signing shares are sensitive and must be sent
 * only through authenticated encrypted transport. This module supplies the
 * cryptographic rounds and message authentication; it does not supply a
 * production transport, durable participant key vault, or notary registry.
 */

import { createHash } from "node:crypto";
import { ed25519, ed25519_FROST } from "@noble/curves/ed25519.js";
import type { DKG_Round1, DKG_Round2, DKG_Secret } from "@noble/curves/abstract/frost.js";
import { bytesToHex, hexToBytes } from "@noble/curves/utils.js";
import {
  createThresholdGroupConfig,
  deriveThresholdParticipantIdentifier,
  FROST_CIPHERSUITE,
  type ThresholdGroupConfig,
  type ThresholdKeyShare,
} from "./pqc-threshold-frost";
import { signMLDSA, verifyMLDSA } from "./pqc-signatures";

export interface ShareTransport {
  broadcastCommitments(fromId: string, commitments: string[]): void;
  sendShare(fromId: string, toId: string, shareHex: string): void;
  getCommitments(fromId: string): string[] | undefined;
  getShare(fromId: string, toId: string): string | undefined;
}

/** Test-only process-local transport; it does not provide secure share delivery. */
export class InMemoryShareTransport implements ShareTransport {
  private commitments = new Map<string, string[]>();
  private shares = new Map<string, string>();

  broadcastCommitments(fromId: string, commitments: string[]): void {
    this.commitments.set(fromId, commitments);
  }

  sendShare(fromId: string, toId: string, shareHex: string): void {
    this.shares.set(`${fromId}→${toId}`, shareHex);
  }

  getCommitments(fromId: string): string[] | undefined {
    return this.commitments.get(fromId);
  }

  getShare(fromId: string, toId: string): string | undefined {
    return this.shares.get(`${fromId}→${toId}`);
  }
}

export interface CeremonyParticipant {
  participantId: string;
  index: number;
  /** Raw 32-byte Ed25519 identity public key registered for this participant. */
  publicKeyHex: string;
}

export interface CeremonyRound1Package {
  ceremonyId: string;
  ciphersuite: typeof FROST_CIPHERSUITE;
  threshold: number;
  totalParticipants: number;
  participantId: string;
  participantIndex: number;
  identifierHex: string;
  commitmentHex: string[];
  proofOfKnowledgeHex: string;
  identitySignatureHex: string;
}

/**
 * Sensitive private share envelope. Transport must encrypt it for recipientId,
 * authenticate senderId, avoid plaintext logs/storage, and bind delivery to this
 * ceremony and transcript hash.
 */
export interface CeremonyRound2Share {
  ceremonyId: string;
  round1TranscriptHash: string;
  senderId: string;
  senderIndex: number;
  recipientId: string;
  recipientIndex: number;
  identifierHex: string;
  signingShareHex: string;
  identitySignatureHex: string;
}

export interface MpcDkgParticipantSession {
  readonly ceremonyId: string;
  readonly participantId: string;
  readonly participantIndex: number;
  readonly threshold: number;
  readonly totalParticipants: number;
  readonly round1Package: Readonly<CeremonyRound1Package>;
}

export interface MpcDkgParticipantResult {
  /** Keep this secret share in the participant's own protected key store. */
  keyShare: ThresholdKeyShare;
  groupConfig: ThresholdGroupConfig;
  /** Public round-one messages for the signed notary transcript. */
  round1Packages: CeremonyRound1Package[];
}

export interface CeremonyTranscriptTrust {
  /** Must be loaded from an independently trusted notary registry. */
  trustedNotaryPublicKeyHex: string;
  trustedPqcNotaryPublicKeyHex?: string;
}

export interface CeremonyTranscript {
  version: 1;
  ciphersuite: typeof FROST_CIPHERSUITE;
  ceremonyId: string;
  threshold: number;
  totalParticipants: number;
  participantIds: string[];
  participantIndices: Record<string, number>;
  participantIdentityPublicKeys: Record<string, string>;
  commitmentVectors: Record<string, string[]>;
  proofOfKnowledgeHex: Record<string, string>;
  round1Signatures: Record<string, string>;
  publicCommitmentsHex: string[];
  aggregatedPublicKeyHex: string;
  completedAt: number;
  notaryAttestation: {
    classicalSignatureHex: string;
    classicalPublicKeyHex: string;
    pqcSignatureHex?: string;
    pqcPublicKeyHex?: string;
  };
}

export interface ParticipantKeyShare {
  participantId: string;
  participantIndex: number;
  ceremonyId: string;
  keyShareHex: string;
  feldmanVerified: boolean;
}

export class MpcKeyCeremonyUnavailableError extends Error {
  readonly code = "MPC_KEY_CEREMONY_UNAVAILABLE";

  constructor() {
    super("The single-process coordinator is disabled. Use participant-local DKG rounds and authenticated encrypted share transport.");
    this.name = "MpcKeyCeremonyUnavailableError";
  }
}

interface LocalParticipantDkgState {
  secret: DKG_Secret;
  participant: CeremonyParticipant;
  participants: CeremonyParticipant[];
  threshold: number;
  ceremonyId: string;
  identityPrivateKey: Uint8Array;
  acceptedRound1Hash?: string;
}

const participantDkgStates = new WeakMap<MpcDkgParticipantSession, LocalParticipantDkgState>();
const MAX_CEREMONY_PARTICIPANTS = 64;
const MAX_CEREMONY_ID_BYTES = 128;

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

function normalizeRoster(
  ceremonyId: string,
  threshold: number,
  participants: readonly CeremonyParticipant[],
): CeremonyParticipant[] {
  if (typeof ceremonyId !== "string" || !ceremonyId.trim() || Buffer.byteLength(ceremonyId, "utf8") > MAX_CEREMONY_ID_BYTES) {
    throw new TypeError(`ceremonyId must contain 1 to ${MAX_CEREMONY_ID_BYTES} UTF-8 bytes.`);
  }
  if (!Array.isArray(participants) || participants.length < 1 || participants.length > MAX_CEREMONY_PARTICIPANTS) {
    throw new RangeError(`A ceremony must contain 1 to ${MAX_CEREMONY_PARTICIPANTS} participants.`);
  }
  if (!Number.isSafeInteger(threshold) || threshold < 1 || threshold > participants.length) {
    throw new RangeError("Ceremony threshold must satisfy 1 <= threshold <= participant count.");
  }
  const ids = new Set<string>();
  const identityKeys = new Set<string>();
  const indices = new Set<number>();
  const roster = participants.map((participant) => {
    if (typeof participant.participantId !== "string" || !participant.participantId.trim() || Buffer.byteLength(participant.participantId, "utf8") > MAX_CEREMONY_ID_BYTES) {
      throw new TypeError("Participant id must contain 1 to 128 UTF-8 bytes.");
    }
    parseHex(participant.publicKeyHex, "participant Ed25519 identity public key", 32);
    const normalizedKey = participant.publicKeyHex.toLowerCase();
    if (
      !Number.isSafeInteger(participant.index) ||
      participant.index < 1 ||
      participant.index > participants.length ||
      ids.has(participant.participantId) ||
      identityKeys.has(normalizedKey) ||
      indices.has(participant.index)
    ) {
      throw new TypeError("Participant ids, identity keys, and indices must be unique and in range.");
    }
    ids.add(participant.participantId);
    identityKeys.add(normalizedKey);
    indices.add(participant.index);
    return { ...participant };
  });
  return roster.sort((left, right) => left.index - right.index);
}

function round1Body(message: CeremonyRound1Package): string {
  return JSON.stringify({
    ceremonyId: message.ceremonyId,
    ciphersuite: message.ciphersuite,
    threshold: message.threshold,
    totalParticipants: message.totalParticipants,
    participantId: message.participantId,
    participantIndex: message.participantIndex,
    identifierHex: message.identifierHex,
    commitmentHex: message.commitmentHex,
    proofOfKnowledgeHex: message.proofOfKnowledgeHex,
  });
}

function round2Body(message: CeremonyRound2Share): string {
  return JSON.stringify({
    ceremonyId: message.ceremonyId,
    round1TranscriptHash: message.round1TranscriptHash,
    senderId: message.senderId,
    senderIndex: message.senderIndex,
    recipientId: message.recipientId,
    recipientIndex: message.recipientIndex,
    identifierHex: message.identifierHex,
    signingShareHex: message.signingShareHex,
  });
}

function toNobleRound1(message: CeremonyRound1Package): DKG_Round1 {
  return {
    identifier: message.identifierHex,
    commitment: message.commitmentHex.map((value) => new Uint8Array(parseHex(value, "FROST DKG commitment", 32))),
    proofOfKnowledge: new Uint8Array(parseHex(message.proofOfKnowledgeHex, "FROST DKG proof of knowledge", 64)),
  };
}

function round1TranscriptHash(packages: readonly CeremonyRound1Package[]): string {
  const canonical = [...packages]
    .sort((left, right) => left.participantIndex - right.participantIndex)
    .map((message) => `${round1Body(message)}.${message.identitySignatureHex}`)
    .join("\n");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function verifyEd25519(message: string, signatureHex: string, publicKeyHex: string): boolean {
  try {
    return ed25519.verify(
      new Uint8Array(parseHex(signatureHex, "Ed25519 signature", 64)),
      new TextEncoder().encode(message),
      new Uint8Array(parseHex(publicKeyHex, "Ed25519 public key", 32)),
    );
  } catch {
    return false;
  }
}

function validateRound1Package(
  message: CeremonyRound1Package,
  ceremonyId: string,
  threshold: number,
  roster: readonly CeremonyParticipant[],
): void {
  const participant = roster.find((entry) => entry.participantId === message.participantId);
  if (
    !participant ||
    message.ceremonyId !== ceremonyId ||
    message.ciphersuite !== FROST_CIPHERSUITE ||
    message.threshold !== threshold ||
    message.totalParticipants !== roster.length ||
    message.participantIndex !== participant.index ||
    message.identifierHex !== deriveThresholdParticipantIdentifier(ceremonyId, participant.participantId) ||
    !Array.isArray(message.commitmentHex) ||
    message.commitmentHex.length !== threshold
  ) {
    throw new TypeError("Round-one package does not match the registered ceremony roster.");
  }
  for (const commitment of message.commitmentHex) parseHex(commitment, "FROST DKG commitment", 32);
  parseHex(message.proofOfKnowledgeHex, "FROST DKG proof of knowledge", 64);
  if (!verifyEd25519(round1Body(message), message.identitySignatureHex, participant.publicKeyHex)) {
    throw new TypeError(`Round-one identity signature is invalid for ${participant.participantId}.`);
  }
}

function validateRound1Packages(
  state: LocalParticipantDkgState,
  peerPackages: readonly CeremonyRound1Package[],
): CeremonyRound1Package[] {
  if (!Array.isArray(peerPackages) || peerPackages.length !== state.participants.length - 1) {
    throw new TypeError("Provide exactly one round-one package from every other participant.");
  }
  const seen = new Set<string>();
  const sorted = [...peerPackages].sort((left, right) => left.participantIndex - right.participantIndex);
  for (const message of sorted) {
    if (message.participantId === state.participant.participantId || seen.has(message.participantId)) {
      throw new TypeError("Round-one package list contains a duplicate or the local participant.");
    }
    validateRound1Package(message, state.ceremonyId, state.threshold, state.participants);
    seen.add(message.participantId);
  }
  if (seen.size !== state.participants.length - 1) throw new TypeError("Round-one packages omit a registered participant.");
  return sorted;
}

/**
 * Verifies every public DKG proof of knowledge without trusting the notary's
 * assertion alone. A temporary verifier participant runs Noble's DKG round 2
 * against the complete public transcript; its private state and unused output
 * shares are discarded immediately.
 */
function verifyRound1Proofs(
  ceremonyId: string,
  threshold: number,
  packages: readonly CeremonyRound1Package[],
): void {
  const participantIdentifiers = new Set(packages.map((message) => message.identifierHex));
  let verifierIdentifier = deriveThresholdParticipantIdentifier(ceremonyId, "__skillos_transcript_verifier__");
  let suffix = 0;
  while (participantIdentifiers.has(verifierIdentifier)) {
    suffix += 1;
    verifierIdentifier = deriveThresholdParticipantIdentifier(ceremonyId, `__skillos_transcript_verifier_${suffix}__`);
  }

  const { secret } = ed25519_FROST.DKG.round1(
    verifierIdentifier,
    { min: threshold, max: packages.length + 1 },
  );
  try {
    // DKG round 2 validates the proof of knowledge and encoding of every input.
    // Output shares are deliberately discarded; this verifier is not a trustee.
    const discardedShares = ed25519_FROST.DKG.round2(secret, packages.map(toNobleRound1));
    for (const share of Object.values(discardedShares)) share.signingShare.fill(0);
  } finally {
    ed25519_FROST.DKG.clean(secret);
  }
}

function sumRound1CommitmentVectors(
  packages: readonly CeremonyRound1Package[],
  threshold: number,
): string[] {
  return Array.from({ length: threshold }, (_, commitmentIndex) => {
    let sum = ed25519.Point.ZERO;
    for (const message of packages) {
      const commitment = message.commitmentHex[commitmentIndex];
      if (!commitment) throw new TypeError("A DKG commitment vector is incomplete.");
      sum = sum.add(ed25519.Point.fromBytes(new Uint8Array(parseHex(commitment, "FROST DKG commitment", 32))));
    }
    return bytesToHex(sum.toBytes());
  });
}

/** Starts one participant's local first round; private polynomial state never leaves this object. */
export function startMpcDkgParticipant(params: {
  ceremonyId: string;
  threshold: number;
  participants: readonly CeremonyParticipant[];
  participantId: string;
  identityPrivateKeyHex: string;
}): { session: MpcDkgParticipantSession; round1Package: CeremonyRound1Package } {
  const { ceremonyId, threshold, participantId } = params;
  const participants = normalizeRoster(ceremonyId, threshold, params.participants);
  const participant = participants.find((entry) => entry.participantId === participantId);
  if (!participant) throw new TypeError("The local participant is not in the registered ceremony roster.");
  const identityPrivateKey = new Uint8Array(parseHex(params.identityPrivateKeyHex, "Ed25519 identity private key", 32));
  const identityPublicKeyHex = bytesToHex(ed25519.getPublicKey(identityPrivateKey));
  if (identityPublicKeyHex !== participant.publicKeyHex.toLowerCase()) {
    throw new TypeError("The local Ed25519 private key does not match its registered participant identity.");
  }

  const identifierHex = deriveThresholdParticipantIdentifier(ceremonyId, participantId);
  const { public: publicRound1, secret } = ed25519_FROST.DKG.round1(
    identifierHex,
    { min: threshold, max: participants.length },
  );
  const unsignedPackage: CeremonyRound1Package = {
    ceremonyId,
    ciphersuite: FROST_CIPHERSUITE,
    threshold,
    totalParticipants: participants.length,
    participantId,
    participantIndex: participant.index,
    identifierHex,
    commitmentHex: publicRound1.commitment.map((commitment) => bytesToHex(commitment)),
    proofOfKnowledgeHex: bytesToHex(publicRound1.proofOfKnowledge),
    identitySignatureHex: "",
  };
  const round1Package = Object.freeze({
    ...unsignedPackage,
    commitmentHex: Object.freeze([...unsignedPackage.commitmentHex]) as unknown as string[],
    identitySignatureHex: bytesToHex(ed25519.sign(new TextEncoder().encode(round1Body(unsignedPackage)), identityPrivateKey)),
  });
  const session: MpcDkgParticipantSession = Object.freeze({
    ceremonyId,
    participantId,
    participantIndex: participant.index,
    threshold,
    totalParticipants: participants.length,
    round1Package,
  });
  participantDkgStates.set(session, {
    secret,
    participant,
    participants,
    threshold,
    ceremonyId,
    identityPrivateKey,
  });
  return { session, round1Package };
}

/** Discards an abandoned DKG session and best-effort erases its local secret state. */
export function discardMpcDkgParticipantSession(session: MpcDkgParticipantSession): boolean {
  const state = participantDkgStates.get(session);
  if (!state) return false;
  participantDkgStates.delete(session);
  try {
    ed25519_FROST.DKG.clean(state.secret);
  } finally {
    state.identityPrivateKey.fill(0);
  }
  return true;
}

/** Authenticates peer commitments, validates FROST proofs, and prepares private round-two shares. */
export function createMpcDkgRound2(params: {
  session: MpcDkgParticipantSession;
  peerRound1Packages: readonly CeremonyRound1Package[];
}): CeremonyRound2Share[] {
  const state = participantDkgStates.get(params.session);
  if (!state) throw new TypeError("Participant DKG session is unknown, expired, or already finalized.");
  const peers = validateRound1Packages(state, params.peerRound1Packages);
  const transcriptPackages = [params.session.round1Package as CeremonyRound1Package, ...peers]
    .sort((left, right) => left.participantIndex - right.participantIndex);
  const transcriptHash = round1TranscriptHash(transcriptPackages);
  const outgoing = ed25519_FROST.DKG.round2(state.secret, peers.map(toNobleRound1));
  state.acceptedRound1Hash = transcriptHash;

  return state.participants
    .filter((recipient) => recipient.participantId !== state.participant.participantId)
    .map((recipient) => {
      const recipientIdentifier = deriveThresholdParticipantIdentifier(state.ceremonyId, recipient.participantId);
      const privateShare: DKG_Round2 | undefined = outgoing[recipientIdentifier];
      if (!privateShare) throw new Error("FROST DKG did not produce the expected recipient share.");
      const unsignedMessage: CeremonyRound2Share = {
        ceremonyId: state.ceremonyId,
        round1TranscriptHash: transcriptHash,
        senderId: state.participant.participantId,
        senderIndex: state.participant.index,
        recipientId: recipient.participantId,
        recipientIndex: recipient.index,
        identifierHex: privateShare.identifier,
        signingShareHex: bytesToHex(privateShare.signingShare),
        identitySignatureHex: "",
      };
      return Object.freeze({
        ...unsignedMessage,
        identitySignatureHex: bytesToHex(ed25519.sign(
          new TextEncoder().encode(round2Body(unsignedMessage)),
          state.identityPrivateKey,
        )),
      });
    });
}

/** Verifies private shares from every peer and finalizes this participant's local key share. */
export function finalizeMpcDkgParticipant(params: {
  session: MpcDkgParticipantSession;
  peerRound1Packages: readonly CeremonyRound1Package[];
  receivedRound2Shares: readonly CeremonyRound2Share[];
}): MpcDkgParticipantResult {
  const state = participantDkgStates.get(params.session);
  if (!state) throw new TypeError("Participant DKG session is unknown, expired, or already finalized.");
  const peers = validateRound1Packages(state, params.peerRound1Packages);
  const allRound1Packages = [params.session.round1Package as CeremonyRound1Package, ...peers]
    .sort((left, right) => left.participantIndex - right.participantIndex);
  const transcriptHash = round1TranscriptHash(allRound1Packages);
  if (!state.acceptedRound1Hash || state.acceptedRound1Hash !== transcriptHash) {
    throw new TypeError("Round-one transcript differs from the transcript authenticated in DKG round two.");
  }
  if (!Array.isArray(params.receivedRound2Shares) || params.receivedRound2Shares.length !== state.participants.length - 1) {
    throw new TypeError("Provide exactly one private round-two share from every other participant.");
  }

  const participantById = new Map(state.participants.map((participant) => [participant.participantId, participant]));
  const receivedBySender = new Map<string, CeremonyRound2Share>();
  for (const share of params.receivedRound2Shares) {
    const sender = participantById.get(share.senderId);
    if (
      !sender ||
      sender.participantId === state.participant.participantId ||
      share.recipientId !== state.participant.participantId ||
      share.recipientIndex !== state.participant.index ||
      share.senderIndex !== sender.index ||
      share.ceremonyId !== state.ceremonyId ||
      share.round1TranscriptHash !== transcriptHash ||
      share.identifierHex !== deriveThresholdParticipantIdentifier(state.ceremonyId, sender.participantId) ||
      receivedBySender.has(sender.participantId) ||
      !verifyEd25519(round2Body(share), share.identitySignatureHex, sender.publicKeyHex)
    ) {
      throw new TypeError("Private round-two share is invalid, duplicated, or addressed to another participant.");
    }
    parseHex(share.signingShareHex, "FROST DKG private signing share", 32);
    receivedBySender.set(sender.participantId, share);
  }
  if (receivedBySender.size !== state.participants.length - 1) {
    throw new TypeError("Private round-two shares omit a registered participant.");
  }

  const round2: DKG_Round2[] = state.participants
    .filter((participant) => participant.participantId !== state.participant.participantId)
    .map((participant) => {
      const share = receivedBySender.get(participant.participantId)!;
      return {
        identifier: share.identifierHex,
        signingShare: new Uint8Array(parseHex(share.signingShareHex, "FROST DKG private signing share", 32)),
      };
    });

  participantDkgStates.delete(params.session);
  try {
    const key = ed25519_FROST.DKG.round3(state.secret, peers.map(toNobleRound1), round2);
    const participantIds = state.participants.map((participant) => participant.participantId);
    const groupConfig = createThresholdGroupConfig(state.ceremonyId, participantIds, key.public);
    const publicEntry = groupConfig.participantPublicKeys.find((entry) => entry.participantId === state.participant.participantId);
    if (!publicEntry) throw new Error("FROST public package omitted the local participant.");
    return {
      keyShare: {
        participantId: state.participant.participantId,
        shareIndex: state.participant.index,
        identifierHex: publicEntry.identifierHex,
        secretShareHex: bytesToHex(key.secret.signingShare),
        publicShareHex: publicEntry.publicKeyHex,
        groupPublicKeyHex: groupConfig.groupPublicKeyHex,
        threshold: groupConfig.threshold,
        totalParticipants: groupConfig.totalParticipants,
      },
      groupConfig,
      round1Packages: allRound1Packages,
    };
  } finally {
    try {
      ed25519_FROST.DKG.clean(state.secret);
    } finally {
      state.identityPrivateKey.fill(0);
    }
  }
}

function canonicalTranscript(transcript: Omit<CeremonyTranscript, "notaryAttestation">): string {
  return JSON.stringify({
    version: transcript.version,
    ciphersuite: transcript.ciphersuite,
    ceremonyId: transcript.ceremonyId,
    threshold: transcript.threshold,
    totalParticipants: transcript.totalParticipants,
    participantIds: transcript.participantIds,
    participantIndices: transcript.participantIndices,
    participantIdentityPublicKeys: transcript.participantIdentityPublicKeys,
    commitmentVectors: transcript.commitmentVectors,
    proofOfKnowledgeHex: transcript.proofOfKnowledgeHex,
    round1Signatures: transcript.round1Signatures,
    publicCommitmentsHex: transcript.publicCommitmentsHex,
    aggregatedPublicKeyHex: transcript.aggregatedPublicKeyHex,
    completedAt: transcript.completedAt,
  });
}

/** Builds and signs the public DKG record. The notary key must be separately protected. */
export async function signCeremonyTranscript(params: {
  ceremonyId: string;
  threshold: number;
  participants: readonly CeremonyParticipant[];
  round1Packages: readonly CeremonyRound1Package[];
  groupConfig: ThresholdGroupConfig;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
  completedAt?: number;
}): Promise<CeremonyTranscript> {
  const participants = normalizeRoster(params.ceremonyId, params.threshold, params.participants);
  if (params.groupConfig.groupId !== params.ceremonyId || params.groupConfig.threshold !== params.threshold || params.groupConfig.totalParticipants !== participants.length) {
    throw new TypeError("Threshold group configuration does not match the ceremony roster.");
  }
  if (!Array.isArray(params.round1Packages) || params.round1Packages.length !== participants.length) {
    throw new TypeError("A complete signed round-one transcript is required.");
  }
  const round1Packages = [...params.round1Packages].sort((left, right) => left.participantIndex - right.participantIndex);
  const seen = new Set<string>();
  for (const message of round1Packages) {
    if (seen.has(message.participantId)) throw new TypeError("Duplicate participant round-one package.");
    validateRound1Package(message, params.ceremonyId, params.threshold, participants);
    seen.add(message.participantId);
  }
  if (seen.size !== participants.length) throw new TypeError("Round-one transcript omits a participant.");
  verifyRound1Proofs(params.ceremonyId, params.threshold, round1Packages);
  const computedCommitments = sumRound1CommitmentVectors(round1Packages, params.threshold);
  if (computedCommitments.some((value, index) => value !== params.groupConfig.publicCommitmentsHex[index])) {
    throw new TypeError("Aggregated DKG commitments do not match participant round-one commitments.");
  }

  const participantIds = participants.map((participant) => participant.participantId);
  const unsignedTranscript: Omit<CeremonyTranscript, "notaryAttestation"> = {
    version: 1,
    ciphersuite: FROST_CIPHERSUITE,
    ceremonyId: params.ceremonyId,
    threshold: params.threshold,
    totalParticipants: participants.length,
    participantIds,
    participantIndices: Object.fromEntries(participants.map((participant) => [participant.participantId, participant.index])),
    participantIdentityPublicKeys: Object.fromEntries(participants.map((participant) => [participant.participantId, participant.publicKeyHex.toLowerCase()])),
    commitmentVectors: Object.fromEntries(round1Packages.map((message) => [message.participantId, [...message.commitmentHex]])),
    proofOfKnowledgeHex: Object.fromEntries(round1Packages.map((message) => [message.participantId, message.proofOfKnowledgeHex])),
    round1Signatures: Object.fromEntries(round1Packages.map((message) => [message.participantId, message.identitySignatureHex])),
    publicCommitmentsHex: [...params.groupConfig.publicCommitmentsHex],
    aggregatedPublicKeyHex: params.groupConfig.groupPublicKeyHex,
    completedAt: params.completedAt ?? Date.now(),
  };
  const body = canonicalTranscript(unsignedTranscript);
  const privateKey = typeof params.notarySigner.privateKey === "string"
    ? new Uint8Array(parseHex(params.notarySigner.privateKey, "notary Ed25519 private key", 32))
    : new Uint8Array(params.notarySigner.privateKey);
  const publicKeyHex = bytesToHex(ed25519.getPublicKey(privateKey));
  if (publicKeyHex !== params.notarySigner.publicKeyHex.toLowerCase()) throw new TypeError("Notary private and public keys do not match.");
  const classicalSignatureHex = bytesToHex(ed25519.sign(new TextEncoder().encode(body), privateKey));
  const notaryAttestation: CeremonyTranscript["notaryAttestation"] = {
    classicalSignatureHex,
    classicalPublicKeyHex: publicKeyHex,
  };
  if (params.pqcSigner) {
    notaryAttestation.pqcSignatureHex = await signMLDSA(body, params.pqcSigner.privateKeyHex, "ML-DSA-65");
    notaryAttestation.pqcPublicKeyHex = params.pqcSigner.publicKeyHex;
    if (!await verifyMLDSA(body, notaryAttestation.pqcSignatureHex, params.pqcSigner.publicKeyHex, "ML-DSA-65")) {
      throw new TypeError("PQC notary private and public keys do not match.");
    }
  }
  return { ...unsignedTranscript, notaryAttestation };
}

/** Verifies participant evidence and a notary signature against a separate trust anchor. */
export async function verifyCeremonyTranscript(
  transcript: CeremonyTranscript,
  trust?: CeremonyTranscriptTrust,
): Promise<{ valid: boolean; reason?: string }> {
  try {
    if (!trust?.trustedNotaryPublicKeyHex) {
      return { valid: false, reason: "A notary public key from a trusted registry is required." };
    }
    if (
      transcript.version !== 1 ||
      transcript.ciphersuite !== FROST_CIPHERSUITE ||
      !transcript.notaryAttestation ||
      !Number.isSafeInteger(transcript.threshold) ||
      !Number.isSafeInteger(transcript.totalParticipants) ||
      transcript.threshold < 1 ||
      transcript.threshold > transcript.totalParticipants ||
      transcript.totalParticipants > MAX_CEREMONY_PARTICIPANTS ||
      transcript.participantIds.length !== transcript.totalParticipants ||
      !Number.isSafeInteger(transcript.completedAt) ||
      transcript.completedAt <= 0 ||
      transcript.publicCommitmentsHex.length !== transcript.threshold ||
      transcript.participantIds.some((participantId) => !participantId.trim())
    ) {
      return { valid: false, reason: "Ceremony transcript is malformed or incomplete." };
    }

    const trustedNotaryKey = trust.trustedNotaryPublicKeyHex.toLowerCase();
    if (transcript.notaryAttestation.classicalPublicKeyHex.toLowerCase() !== trustedNotaryKey) {
      return { valid: false, reason: "Transcript signer is not the trusted notary." };
    }
    const body = canonicalTranscript(transcript);
    if (!verifyEd25519(body, transcript.notaryAttestation.classicalSignatureHex, trustedNotaryKey)) {
      return { valid: false, reason: "Invalid trusted notary signature." };
    }

    const roster = normalizeRoster(
      transcript.ceremonyId,
      transcript.threshold,
      transcript.participantIds.map((participantId) => ({
        participantId,
        index: transcript.participantIndices[participantId]!,
        publicKeyHex: transcript.participantIdentityPublicKeys[participantId]!,
      })),
    );
    if (roster.length !== transcript.totalParticipants) return { valid: false, reason: "Ceremony participant roster is incomplete." };

    const round1Packages: CeremonyRound1Package[] = roster.map((participant) => {
      const packageMessage: CeremonyRound1Package = {
        ceremonyId: transcript.ceremonyId,
        ciphersuite: FROST_CIPHERSUITE,
        threshold: transcript.threshold,
        totalParticipants: transcript.totalParticipants,
        participantId: participant.participantId,
        participantIndex: participant.index,
        identifierHex: deriveThresholdParticipantIdentifier(transcript.ceremonyId, participant.participantId),
        commitmentHex: transcript.commitmentVectors[participant.participantId] ?? [],
        proofOfKnowledgeHex: transcript.proofOfKnowledgeHex[participant.participantId] ?? "",
        identitySignatureHex: transcript.round1Signatures[participant.participantId] ?? "",
      };
      validateRound1Package(packageMessage, transcript.ceremonyId, transcript.threshold, roster);
      return packageMessage;
    });
    verifyRound1Proofs(transcript.ceremonyId, transcript.threshold, round1Packages);
    const computedCommitments = sumRound1CommitmentVectors(round1Packages, transcript.threshold);
    if (computedCommitments.some((value, index) => value !== transcript.publicCommitmentsHex[index])) {
      return { valid: false, reason: "Aggregated commitments do not match signed participant commitments." };
    }
    if (transcript.aggregatedPublicKeyHex !== transcript.publicCommitmentsHex[0]) {
      return { valid: false, reason: "Group public key does not match the first aggregate commitment." };
    }

    if (transcript.notaryAttestation.pqcSignatureHex) {
      if (!trust.trustedPqcNotaryPublicKeyHex) {
        return { valid: false, reason: "A trusted ML-DSA notary key is required to verify the included PQC attestation." };
      }
      if (transcript.notaryAttestation.pqcPublicKeyHex?.toLowerCase() !== trust.trustedPqcNotaryPublicKeyHex.toLowerCase()) {
        return { valid: false, reason: "PQC transcript attestation key is not the trusted notary key." };
      }
      const pqcValid = await verifyMLDSA(
        body,
        transcript.notaryAttestation.pqcSignatureHex,
        trust.trustedPqcNotaryPublicKeyHex,
        "ML-DSA-65",
      );
      if (!pqcValid) return { valid: false, reason: "Invalid ML-DSA transcript attestation." };
    }
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      reason: error instanceof Error ? `Invalid ceremony transcript: ${error.message}` : "Invalid ceremony transcript.",
    };
  }
}

/**
 * Compatibility entry point retained but intentionally refuses to coordinate
 * all secret shares inside one application process. Use startMpcDkgParticipant,
 * createMpcDkgRound2, and finalizeMpcDkgParticipant in independent trustee
 * runtimes; a production transport/notary adapter is still required.
 */
export async function runKeyGenerationCeremony(_params: {
  ceremonyId: string;
  threshold: number;
  participants: CeremonyParticipant[];
  transport?: ShareTransport;
  notarySigner: { privateKey: Uint8Array | string; publicKeyHex: string };
  pqcSigner?: { privateKeyHex: string; publicKeyHex: string };
}): Promise<{ transcript: CeremonyTranscript; keyShares: ParticipantKeyShare[] }> {
  throw new MpcKeyCeremonyUnavailableError();
}
