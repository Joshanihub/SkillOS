import assert from "node:assert/strict";
import test from "node:test";
import {
  verifyTrusteeSignatureProof,
  verifyWebAuthnAssertion,
} from "./hardware-signer";
import { createMockWebAuthnAssertion } from "./hardware-signer.test-helpers";

const canonicalPayload = "audit proof for WebAuthn origin and policy checks";

test("WebAuthn origin and RP ID checks reject proofs outside the configured relying party", async () => {
  const { proof } = await createMockWebAuthnAssertion({ canonicalPayload });
  const originalClientData = JSON.parse(
    Buffer.from(proof.webAuthn!.clientDataJSON, "base64url").toString("utf8"),
  ) as Record<string, unknown>;
  originalClientData.origin = "https://attacker.invalid";
  proof.webAuthn!.clientDataJSON = Buffer.from(JSON.stringify(originalClientData)).toString("base64url");

  const originResult = await verifyWebAuthnAssertion({ canonicalPayload, proof });
  assert.equal(originResult.valid, false);
  assert.match(originResult.reason ?? "", /origin/i);

  const { proof: wrongRpProof } = await createMockWebAuthnAssertion({ canonicalPayload });
  const authenticatorData = Buffer.from(wrongRpProof.webAuthn!.authenticatorData, "hex");
  authenticatorData[0] ^= 0xff;
  wrongRpProof.webAuthn!.authenticatorData = authenticatorData.toString("hex");

  const rpResult = await verifyWebAuthnAssertion({ canonicalPayload, proof: wrongRpProof });
  assert.equal(rpResult.valid, false);
  assert.match(rpResult.reason ?? "", /relying-party ID/i);
});

test("hardware-required policy rejects a signature without validated hardware attestation", async () => {
  const { proof, publicKeyHex } = await createMockWebAuthnAssertion({ canonicalPayload });
  const verification = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: proof,
    publicKeyHex,
    requireHardwareSigners: true,
  });

  assert.equal(verification.valid, false);
  assert.equal(verification.hardwareBacked, false);
  assert.match(verification.reason ?? "", /hardware attestation/i);
});

test("signature verification without a public key fails closed", async () => {
  const verification = await verifyTrusteeSignatureProof({
    canonicalPayload,
    signature: {
      signerType: "ED25519_RAW",
      signatureHex: "00",
      algorithm: "Ed25519",
      publicKeyHex: "",
    },
  });

  assert.equal(verification.valid, false);
  assert.match(verification.reason ?? "", /public key/i);
});
