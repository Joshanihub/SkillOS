import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPair, signPayload } from "./crypto";
import {
  batchAnchorCertifications,
  certifyCustomModel,
  listCertifiedModels,
  serializeModelManifestForSignature,
  verifyModelBatchCheckpoint,
  verifyModelManifestSignature,
  verifyModelProvenance,
  type ModelLineageManifest,
} from "./model-provenance";

function unsignedManifest(): ModelLineageManifest {
  return {
    modelId: "custom-test-model",
    provider: "test-provider",
    checkpointDigest: "a".repeat(64),
    trainingDatasetDigest: "b".repeat(64),
    certifiedAt: 1_700_000_000_000,
    certifier: "test-certifier",
    signature: "",
  };
}

test("manifest signature integrity does not establish independent model provenance", async () => {
  const keyPair = await generateKeyPair("model-provenance-test");
  const manifest = unsignedManifest();
  const signedManifest: ModelLineageManifest = {
    ...manifest,
    signingKeyId: keyPair.keyId,
    signingPublicKeyHex: Buffer.from(keyPair.publicKey).toString("hex"),
  };
  signedManifest.signature = await signPayload(
    serializeModelManifestForSignature(signedManifest),
    keyPair.privateKey,
  );

  assert.equal(verifyModelManifestSignature(signedManifest), true);
  assert.equal(verifyModelProvenance({ modelId: "custom-test-model" }).verified, false, "unregistered manifests must not become globally certified");
  assert.equal(listCertifiedModels().length, 0, "an embedded public key is not a trusted provider key");
});

test("manifest signature verification rejects altered or incomplete receipts", async () => {
  const keyPair = await generateKeyPair("model-provenance-invalid-test");
  const manifest = unsignedManifest();
  const signedManifest: ModelLineageManifest = {
    ...manifest,
    signingKeyId: keyPair.keyId,
    signingPublicKeyHex: Buffer.from(keyPair.publicKey).toString("hex"),
    signature: "0".repeat(128),
  };

  assert.equal(verifyModelManifestSignature(manifest), false);
  assert.equal(verifyModelManifestSignature(signedManifest), false);
  assert.equal(verifyModelManifestSignature({ ...signedManifest, checkpointDigest: "c".repeat(64) }), false);
});

test("known model names stay unavailable instead of using fabricated built-in evidence", () => {
  const verification = verifyModelProvenance({ modelId: "claude-3-7-sonnet-20250219" });
  assert.equal(verification.verified, false);
  assert.equal(verification.lineageValid, false);
  assert.equal(verification.watermarkVerified, false);
  assert.match(verification.reason ?? "", /Independent provider manifests/i);
  assert.equal(listCertifiedModels().length, 0);
});

test("self-attestation cannot certify or register caller-supplied model metadata", async () => {
  await assert.rejects(
    certifyCustomModel(unsignedManifest()),
    /Independent provider manifests and trusted verification keys are not configured/i,
  );
  assert.equal(verifyModelProvenance({ modelId: "custom-test-model" }).verified, false);
  assert.deepEqual(listCertifiedModels(), []);
});

test("batch anchoring and verification fail closed without creating trusted evidence", async () => {
  await assert.rejects(
    batchAnchorCertifications(["custom-test-model"], { cloudPush: true }),
    /Independent provider manifests and trusted verification keys are not configured/i,
  );

  const result = await verifyModelBatchCheckpoint({
    batchId: "forged",
    modelCount: 0,
    modelIds: [],
    merkleRoot: "0".repeat(64),
    merkleHashAlgorithm: "sha3-256",
    casUri: "cas://sha256:forged",
    casDigest: "0".repeat(64),
    anchoredAt: Date.now(),
    signingKeyId: "untrusted",
    signature: "0".repeat(128),
  });

  assert.equal(result.valid, false);
  assert.match(result.reason ?? "", /Independent provider manifests/i);
  assert.deepEqual(listCertifiedModels(), []);
});
