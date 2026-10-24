import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPair, signPayload } from "./crypto";
import {
  listCertifiedModels,
  serializeModelManifestForSignature,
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

test("model certification accepts a real Ed25519 receipt", async () => {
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
});

test("model certification rejects altered or incomplete receipts", async () => {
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

test("built-in placeholder manifests stay unverified instead of claiming certification", () => {
  const verification = verifyModelProvenance({ modelId: "claude-3-7-sonnet-20250219" });
  assert.equal(verification.verified, false);
  assert.match(verification.reason ?? "", /cryptographically verifiable/i);
  assert.equal(listCertifiedModels().length, 0);
});
