import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPair, signPayload } from "./crypto";
import {
  MpcKeyCeremonyUnavailableError,
  runKeyGenerationCeremony,
  verifyCeremonyTranscript,
  type CeremonyTranscript,
  type ShareTransport,
} from "./mpc-key-ceremony";

test("key ceremony fails before producing shares or sending transport messages", async () => {
  let transportCalls = 0;
  const transport: ShareTransport = {
    broadcastCommitments: () => { transportCalls += 1; },
    sendShare: () => { transportCalls += 1; },
    getCommitments: () => undefined,
    getShare: () => undefined,
  };

  await assert.rejects(
    runKeyGenerationCeremony({
      ceremonyId: "test-ceremony",
      threshold: 2,
      participants: [
        { participantId: "trustee-a", index: 1, publicKeyHex: "a".repeat(64) },
        { participantId: "trustee-b", index: 2, publicKeyHex: "b".repeat(64) },
        { participantId: "trustee-c", index: 3, publicKeyHex: "c".repeat(64) },
      ],
      transport,
      notarySigner: { privateKey: "unused", publicKeyHex: "0".repeat(64) },
    }),
    (error: unknown) => error instanceof MpcKeyCeremonyUnavailableError && error.code === "MPC_KEY_CEREMONY_UNAVAILABLE",
  );

  assert.equal(transportCalls, 0);
});

test("even a valid self-signed transcript is not trusted without a notary registry", async () => {
  const notary = await generateKeyPair("untrusted-mpc-notary-test");
  const transcript: CeremonyTranscript = {
    ceremonyId: "self-signed-test",
    threshold: 2,
    totalParticipants: 3,
    participantIds: ["trustee-a", "trustee-b", "trustee-c"],
    commitmentVectors: {},
    aggregatedPublicKeyHex: "0".repeat(64),
    completedAt: 1_700_000_000,
    notaryAttestation: {
      classicalSignatureHex: "",
      classicalPublicKeyHex: Buffer.from(notary.publicKey).toString("hex"),
    },
  };
  const signedPayload = JSON.stringify({
    ceremonyId: transcript.ceremonyId,
    threshold: transcript.threshold,
    totalParticipants: transcript.totalParticipants,
    participantIds: transcript.participantIds,
    aggregatedPublicKeyHex: transcript.aggregatedPublicKeyHex,
  });
  transcript.notaryAttestation.classicalSignatureHex = await signPayload(signedPayload, notary.privateKey);

  const verification = await verifyCeremonyTranscript(transcript);
  assert.equal(verification.valid, false);
  assert.match(verification.reason ?? "", /trusted notary verification are not configured/i);
});

test("verification stays unavailable for malformed or incomplete transcript evidence", async () => {
  const verification = await verifyCeremonyTranscript({} as CeremonyTranscript);

  assert.equal(verification.valid, false);
  assert.match(verification.reason ?? "", /Cryptographic distributed key generation/i);
});
