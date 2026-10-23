import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createEnclaveAttestation,
  EnclaveAttestationUnavailableError,
  verifyEnclaveAttestation,
} from "./tee-attestation";

const callerSuppliedDocument = {
  attestationId: "forged",
  enclaveType: "aws-nitro" as const,
  measurements: { pcr0: "a".repeat(96), pcr1: "b".repeat(96), pcr2: "c".repeat(96) },
  nonce: "caller-nonce",
  userDataHash: "d".repeat(64),
  timestamp: Date.now(),
  hardwareSignature: "not-a-provider-signature",
  verified: false as const,
};

test("attestation creation reports unavailable without a provider-backed signer", async () => {
  await assert.rejects(
    createEnclaveAttestation({
      enclaveType: "aws-nitro",
      measurements: callerSuppliedDocument.measurements,
      agentPublicKey: "caller-supplied-key",
    }),
    (error: unknown) => error instanceof EnclaveAttestationUnavailableError
      && error.code === "ATTESTATION_PROVIDER_UNAVAILABLE",
  );
});

test("verification never trusts a caller's verified flag or unvalidated signature", async () => {
  const verification = await verifyEnclaveAttestation({ ...callerSuppliedDocument, verified: true } as never);
  assert.equal(verification.valid, false);
  assert.equal(verification.pcrMatch, false);
  assert.match(verification.reason, /certificate, signature, nonce, freshness, and measurement verification/);
});

test("verification rejects malformed or missing documents without throwing", async () => {
  const verification = await verifyEnclaveAttestation(null as never);
  assert.equal(verification.valid, false);
  assert.equal(verification.attestationId, "unavailable");
});
