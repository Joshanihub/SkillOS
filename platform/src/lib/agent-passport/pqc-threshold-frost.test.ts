import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateThresholdSignatures,
  createPartialThresholdSignature,
  createThresholdSigningCommitment,
  deriveThresholdParticipantIdentifier,
  generateThresholdKeyShares,
  verifyThresholdSignature,
  type AggregatedThresholdSignature,
} from "./pqc-threshold-frost";

async function createValidAggregate() {
  const { config, shares } = generateThresholdKeyShares({ groupId: "test-group", threshold: 2, totalParticipants: 3 });
  const selectedShares = shares.slice(0, 2);
  const states = selectedShares.map((share) => createThresholdSigningCommitment({ config, share }));
  const commitments = states.map((entry) => entry.commitment);
  const payload = "approve deployment digest 4f47";
  const partialSignatures = selectedShares.map((share, index) => createPartialThresholdSignature({
    config,
    share,
    state: states[index]!.state,
    payload,
    commitments,
  }));
  return {
    config,
    payload,
    states,
    commitments,
    partialSignatures,
    signature: await aggregateThresholdSignatures({ config, payload, commitments, partialSignatures }),
    selectedShares,
  };
}

test("real 2-of-3 trusted-dealer FROST shares sign and verify a domain-bound payload", async () => {
  const { config, payload, signature } = await createValidAggregate();
  const result = await verifyThresholdSignature({ config, payload, signature });

  assert.deepEqual(result, { valid: true, assurance: "CLASSICAL_THRESHOLD" });
  assert.equal(signature.signingTranscript.partialSignatures.length, 2);
});

test("FROST verification rejects altered payloads, malformed legacy claims, and tampered shares", async () => {
  const { config, payload, signature } = await createValidAggregate();
  const wrongPayload = await verifyThresholdSignature({ config, payload: `${payload}!`, signature });
  assert.equal(wrongPayload.valid, false);

  const forgedLegacy = {
    groupId: config.groupId,
    payloadHash: signature.payloadHash,
    thresholdSignatureHex: "00".repeat(64),
    participatingIndices: [1, 2],
    participatingParticipantIds: ["participant_node_1", "participant_node_2"],
    aggregatedAt: Date.now(),
  } as AggregatedThresholdSignature;
  const legacyResult = await verifyThresholdSignature({ config, payload, signature: forgedLegacy });
  assert.equal(legacyResult.valid, false);
  assert.match(legacyResult.reason ?? "", /transcript is required/i);

  const tampered: AggregatedThresholdSignature = {
    ...signature,
    signingTranscript: {
      ...signature.signingTranscript,
      partialSignatures: signature.signingTranscript.partialSignatures.map((share, index) =>
        index === 0 ? { ...share, partialSigHex: "00".repeat(32) } : share,
      ),
    },
  };
  const tamperedResult = await verifyThresholdSignature({ config, payload, signature: tampered });
  assert.equal(tamperedResult.valid, false);

  const unsupportedAttestation = {
    ...signature,
    pqcAttestation: {
      signatureHex: "aa".repeat(32),
      publicKeyHex: "bb".repeat(32),
      algorithm: "UNSUPPORTED" as unknown as "ML-DSA-65",
    },
  };
  const unsupportedResult = await verifyThresholdSignature({ config, payload, signature: unsupportedAttestation });
  assert.equal(unsupportedResult.valid, false);
  assert.match(unsupportedResult.reason ?? "", /malformed or unsupported/i);
});

test("aggregation rejects duplicate signers and consumes each signing nonce once", async () => {
  const { config, payload, states, commitments, partialSignatures, selectedShares } = await createValidAggregate();
  await assert.rejects(() => aggregateThresholdSignatures({
    config,
    payload,
    commitments: [commitments[0]!, commitments[0]!],
    partialSignatures: [partialSignatures[0]!, partialSignatures[0]!],
  }), /distinct|duplicate/i);

  assert.throws(() => createPartialThresholdSignature({
    config,
    share: selectedShares[0]!,
    state: states[0]!.state,
    payload,
    commitments,
  }), /unknown, expired, or already consumed/i);
});

test("a claimed ML-DSA attestation requires a trusted notary key", async () => {
  const { config, payload, signature } = await createValidAggregate();
  const withUntrustedAttestation = {
    ...signature,
    pqcAttestation: {
      signatureHex: "aa".repeat(32),
      publicKeyHex: "bb".repeat(32),
      algorithm: "ML-DSA-65" as const,
    },
  };
  const result = await verifyThresholdSignature({ config, payload, signature: withUntrustedAttestation });
  assert.equal(result.valid, false);
  assert.match(result.reason ?? "", /trusted ML-DSA notary key/i);
});

test("a secret share from another group is rejected by its VSS public package", () => {
  const trustedGroup = generateThresholdKeyShares({ groupId: "trusted-group", threshold: 2, totalParticipants: 3 });
  const otherGroup = generateThresholdKeyShares({ groupId: "trusted-group", threshold: 2, totalParticipants: 3 });
  assert.throws(() => createThresholdSigningCommitment({
    config: trustedGroup.config,
    share: otherGroup.shares[0]!,
  }));
});

test("participant identifiers use an unambiguous domain-separated group and trustee tuple", () => {
  const first = deriveThresholdParticipantIdentifier("group\u0000participant", "node");
  const second = deriveThresholdParticipantIdentifier("group", "participant\u0000node");

  assert.notEqual(first, second);
});
