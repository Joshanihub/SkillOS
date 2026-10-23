import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import {
  buildTrusteePossessionMessage,
  createTrusteePossessionChallengeMaterial,
  matchesTrusteeChallengeNonce,
  sha256Hex,
  verifyTrusteePossessionSignature,
} from "./trustee-possession";

function createEd25519Signer() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const publicKeyHex = publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  return { privateKey, publicKeyHex };
}

test("trustee possession challenge is nonce-bound, tenant-bound, and short-lived", () => {
  const signer = createEd25519Signer();
  const challenge = createTrusteePossessionChallengeMaterial({
    id: "challenge-1",
    consortiumId: "consortium-a",
    did: "did:web:example.test:trustee-1",
    publicKeyHex: signer.publicKeyHex,
    nowSeconds: 1_800_000_000,
  });
  const decoded = JSON.parse(challenge.message);

  assert.equal(decoded.challengeId, "challenge-1");
  assert.equal(decoded.consortiumId, "consortium-a");
  assert.equal(decoded.expiresAt, 1_800_000_300);
  assert.equal(challenge.nonceHash, sha256Hex(challenge.nonce));
  assert.equal(challenge.keyFingerprint, sha256Hex(signer.publicKeyHex));
  assert.equal(matchesTrusteeChallengeNonce(challenge.nonce, challenge.nonceHash), true);
  assert.equal(matchesTrusteeChallengeNonce("0".repeat(64), challenge.nonceHash), false);
});

test("trustee possession verifies valid Ed25519 signatures and rejects changed data", () => {
  const signer = createEd25519Signer();
  const message = buildTrusteePossessionMessage({
    id: "challenge-2",
    consortiumId: "consortium-a",
    did: "did:web:example.test:trustee-1",
    nonce: "12".repeat(32),
    expiresAt: 1_800_000_300,
  });
  const signatureHex = sign(null, Buffer.from(message), signer.privateKey).toString("hex");

  assert.equal(verifyTrusteePossessionSignature({ publicKeyHex: signer.publicKeyHex, signatureHex, message }), true);
  assert.equal(verifyTrusteePossessionSignature({ publicKeyHex: signer.publicKeyHex, signatureHex, message: `${message} ` }), false);
  assert.equal(verifyTrusteePossessionSignature({ publicKeyHex: "0".repeat(64), signatureHex, message }), false);
  assert.equal(verifyTrusteePossessionSignature({ publicKeyHex: signer.publicKeyHex, signatureHex: "00", message }), false);
});
