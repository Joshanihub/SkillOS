import assert from "node:assert/strict";
import { test } from "node:test";
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex } from "@noble/curves/utils.js";
import {
  aggregateThresholdSignatures,
  createPartialThresholdSignature,
  createThresholdSigningCommitment,
  verifyThresholdSignature,
} from "./pqc-threshold-frost";
import {
  createMpcDkgRound2,
  discardMpcDkgParticipantSession,
  finalizeMpcDkgParticipant,
  MpcKeyCeremonyUnavailableError,
  runKeyGenerationCeremony,
  signCeremonyTranscript,
  startMpcDkgParticipant,
  verifyCeremonyTranscript,
  type CeremonyParticipant,
  type CeremonyTranscript,
} from "./mpc-key-ceremony";

function createParticipants(count = 3) {
  const identities = Array.from({ length: count }, () => ed25519.keygen());
  const participants: CeremonyParticipant[] = identities.map((identity, index) => ({
    participantId: `trustee-${index + 1}`,
    index: index + 1,
    publicKeyHex: bytesToHex(identity.publicKey),
  }));
  return { identities, participants };
}

function createSessions(ceremonyId: string, threshold: number, participants: CeremonyParticipant[], identities: ReturnType<typeof ed25519.keygen>[]) {
  return participants.map((participant, index) => startMpcDkgParticipant({
    ceremonyId,
    threshold,
    participants,
    participantId: participant.participantId,
    identityPrivateKeyHex: bytesToHex(identities[index]!.secretKey),
  }));
}

function peerRound1Packages(index: number, round1Packages: readonly ReturnType<typeof startMpcDkgParticipant>["round1Package"][]) {
  return round1Packages.filter((_, packageIndex) => packageIndex !== index);
}

function canonicalTranscriptForTest(transcript: CeremonyTranscript): string {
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

test("independent 2-of-3 DKG participants derive the same public key and create real threshold signatures", () => {
  const ceremonyId = "dkg-test-2026-10";
  const threshold = 2;
  const { identities, participants } = createParticipants();
  const sessions = createSessions(ceremonyId, threshold, participants, identities);
  const round1Packages = sessions.map((entry) => entry.round1Package);
  const round2Packages = sessions.map((entry, index) => createMpcDkgRound2({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
  }));
  const participantResults = sessions.map((entry, index) => finalizeMpcDkgParticipant({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
    receivedRound2Shares: round2Packages.flat().filter((share) => share.recipientId === entry.session.participantId),
  }));

  const firstGroupConfig = participantResults[0]!.groupConfig;
  assert.ok(participantResults.every((result) => result.groupConfig.groupPublicKeyHex === firstGroupConfig.groupPublicKeyHex));
  assert.equal(new Set(participantResults.map((result) => result.keyShare.secretShareHex)).size, 3);

  const signers = participantResults.slice(0, 2).map((result) => result.keyShare);
  const signingStates = signers.map((share) => createThresholdSigningCommitment({ config: firstGroupConfig, share }));
  const commitments = signingStates.map((entry) => entry.commitment);
  const payload = "kill-switch-order: tenant=test; action=activate";
  const partialSignatures = signers.map((share, index) => createPartialThresholdSignature({
    config: firstGroupConfig,
    share,
    state: signingStates[index]!.state,
    payload,
    commitments,
  }));
  const signature = aggregateThresholdSignatures({ config: firstGroupConfig, payload, commitments, partialSignatures });
  return signature.then(async (aggregate) => {
    assert.deepEqual(await verifyThresholdSignature({ config: firstGroupConfig, payload, signature: aggregate }), {
      valid: true,
      assurance: "CLASSICAL_THRESHOLD",
    });
  });
});

test("DKG refuses unauthenticated, substituted, duplicate, and sub-threshold round messages", () => {
  const { identities, participants } = createParticipants();
  const sessions = createSessions("bad-round-test", 2, participants, identities);
  const round1Packages = sessions.map((entry) => entry.round1Package);
  const target = sessions[0]!;
  const peers = peerRound1Packages(0, round1Packages);

  assert.throws(() => createMpcDkgRound2({ session: target.session, peerRound1Packages: peers.slice(0, 1) }), /exactly one round-one package/i);
  assert.throws(() => createMpcDkgRound2({
    session: target.session,
    peerRound1Packages: [peers[0]!, { ...peers[1]!, participantId: peers[0]!.participantId }],
  }), /duplicate|registered ceremony roster/i);
  const alteredPackage = {
    ...peers[0]!,
    commitmentHex: ["00".repeat(32), peers[0]!.commitmentHex[1]!],
  };
  assert.throws(() => createMpcDkgRound2({
    session: target.session,
    peerRound1Packages: [alteredPackage, peers[1]!],
  }), /identity signature is invalid|FROST DKG/i);
});

test("DKG rejects tampered private round-two shares before finalizing", () => {
  const { identities, participants } = createParticipants();
  const sessions = createSessions("bad-share-test", 2, participants, identities);
  const round1Packages = sessions.map((entry) => entry.round1Package);
  const round2Packages = sessions.map((entry, index) => createMpcDkgRound2({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
  }));
  const receiver = sessions[0]!;
  const received = round2Packages.flat().filter((share) => share.recipientId === receiver.session.participantId);
  const altered = received.map((share, index) => index === 0 ? { ...share, signingShareHex: "00".repeat(32) } : share);

  assert.throws(() => finalizeMpcDkgParticipant({
    session: receiver.session,
    peerRound1Packages: peerRound1Packages(0, round1Packages),
    receivedRound2Shares: altered,
  }), /private round-two share is invalid/i);
});

test("an abandoned participant session can be discarded and cannot resume DKG", () => {
  const { identities, participants } = createParticipants();
  const entry = createSessions("discard-session-test", 2, participants, identities)[0]!;

  assert.equal(discardMpcDkgParticipantSession(entry.session), true);
  assert.equal(discardMpcDkgParticipantSession(entry.session), false);
  assert.throws(() => createMpcDkgRound2({
    session: entry.session,
    peerRound1Packages: [],
  }), /unknown, expired, or already finalized/i);
});

test("a trusted notary transcript verifies; changed participant commitments fail", async () => {
  const ceremonyId = "notary-transcript-test";
  const { identities, participants } = createParticipants();
  const sessions = createSessions(ceremonyId, 2, participants, identities);
  const round1Packages = sessions.map((entry) => entry.round1Package);
  const round2Packages = sessions.map((entry, index) => createMpcDkgRound2({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
  }));
  const participantResults = sessions.map((entry, index) => finalizeMpcDkgParticipant({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
    receivedRound2Shares: round2Packages.flat().filter((share) => share.recipientId === entry.session.participantId),
  }));
  const notary = ed25519.keygen();
  const transcript = await signCeremonyTranscript({
    ceremonyId,
    threshold: 2,
    participants,
    round1Packages,
    groupConfig: participantResults[0]!.groupConfig,
    notarySigner: { privateKey: notary.secretKey, publicKeyHex: bytesToHex(notary.publicKey) },
  });

  assert.deepEqual(await verifyCeremonyTranscript(transcript, { trustedNotaryPublicKeyHex: bytesToHex(notary.publicKey) }), { valid: true });
  const altered = {
    ...transcript,
    commitmentVectors: {
      ...transcript.commitmentVectors,
      [participants[0]!.participantId]: ["00".repeat(32), ...transcript.commitmentVectors[participants[0]!.participantId]!.slice(1)],
    },
  };
  assert.equal((await verifyCeremonyTranscript(altered, { trustedNotaryPublicKeyHex: bytesToHex(notary.publicKey) })).valid, false);
  assert.equal((await verifyCeremonyTranscript(transcript)).valid, false);
});

test("a trusted notary cannot certify a round-one package with a false proof of knowledge", async () => {
  const ceremonyId = "invalid-dkg-proof-test";
  const { identities, participants } = createParticipants();
  const sessions = createSessions(ceremonyId, 2, participants, identities);
  const round1Packages = sessions.map((entry) => entry.round1Package);
  const round2Packages = sessions.map((entry, index) => createMpcDkgRound2({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
  }));
  const participantResults = sessions.map((entry, index) => finalizeMpcDkgParticipant({
    session: entry.session,
    peerRound1Packages: peerRound1Packages(index, round1Packages),
    receivedRound2Shares: round2Packages.flat().filter((share) => share.recipientId === entry.session.participantId),
  }));
  const notary = ed25519.keygen();
  const validTranscript = await signCeremonyTranscript({
    ceremonyId,
    threshold: 2,
    participants,
    round1Packages,
    groupConfig: participantResults[0]!.groupConfig,
    notarySigner: { privateKey: notary.secretKey, publicKeyHex: bytesToHex(notary.publicKey) },
  });
  const forgedProof = {
    ...round1Packages[0]!,
    proofOfKnowledgeHex: "00".repeat(64),
  };
  const forgedBody = JSON.stringify({
    ceremonyId: forgedProof.ceremonyId,
    ciphersuite: forgedProof.ciphersuite,
    threshold: forgedProof.threshold,
    totalParticipants: forgedProof.totalParticipants,
    participantId: forgedProof.participantId,
    participantIndex: forgedProof.participantIndex,
    identifierHex: forgedProof.identifierHex,
    commitmentHex: forgedProof.commitmentHex,
    proofOfKnowledgeHex: forgedProof.proofOfKnowledgeHex,
  });
  forgedProof.identitySignatureHex = bytesToHex(ed25519.sign(
    new TextEncoder().encode(forgedBody),
    identities[0]!.secretKey,
  ));

  const forgedTranscript: CeremonyTranscript = {
    ...validTranscript,
    proofOfKnowledgeHex: {
      ...validTranscript.proofOfKnowledgeHex,
      [forgedProof.participantId]: forgedProof.proofOfKnowledgeHex,
    },
    round1Signatures: {
      ...validTranscript.round1Signatures,
      [forgedProof.participantId]: forgedProof.identitySignatureHex,
    },
    notaryAttestation: {
      classicalSignatureHex: "",
      classicalPublicKeyHex: bytesToHex(notary.publicKey),
    },
  };
  forgedTranscript.notaryAttestation.classicalSignatureHex = bytesToHex(ed25519.sign(
    new TextEncoder().encode(canonicalTranscriptForTest(forgedTranscript)),
    notary.secretKey,
  ));
  assert.equal((await verifyCeremonyTranscript(forgedTranscript, {
    trustedNotaryPublicKeyHex: bytesToHex(notary.publicKey),
  })).valid, false);

  await assert.rejects(() => signCeremonyTranscript({
    ceremonyId,
    threshold: 2,
    participants,
    round1Packages: [forgedProof, ...round1Packages.slice(1)],
    groupConfig: participantResults[0]!.groupConfig,
    notarySigner: { privateKey: notary.secretKey, publicKeyHex: bytesToHex(notary.publicKey) },
  }));
});

test("the single-process legacy coordinator stays disabled rather than exposing all shares", async () => {
  const { participants } = createParticipants();
  await assert.rejects(
    runKeyGenerationCeremony({
      ceremonyId: "centralized-attempt",
      threshold: 2,
      participants,
      notarySigner: { privateKey: "unused", publicKeyHex: "00".repeat(32) },
    }),
    (error: unknown) => error instanceof MpcKeyCeremonyUnavailableError && error.code === "MPC_KEY_CEREMONY_UNAVAILABLE",
  );
});
