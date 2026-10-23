import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("enclave attestation generation fails closed without a provider integration", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/attestation/enclave", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      enclaveType: "aws-nitro",
      measurements: { pcr0: "a".repeat(64), pcr1: "b".repeat(64), pcr2: "c".repeat(64) },
      agentPublicKey: "caller-supplied-public-key-value-which-is-not-proof",
    }),
  }));

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Provider-backed enclave attestation is not configured. No hardware attestation was created or verified.",
    code: "ATTESTATION_PROVIDER_UNAVAILABLE",
  });
});

test("enclave attestation verification fails closed instead of trusting caller-supplied claims", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/attestation/enclave", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "verify",
      attestationDoc: {
        attestationId: "forged",
        enclaveType: "aws-nitro",
        timestamp: Date.now(),
        measurements: { pcr0: "a".repeat(64) },
        hardwareSignature: "caller-supplied",
        verified: true,
      },
    }),
  }));

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, "ATTESTATION_PROVIDER_UNAVAILABLE");
  assert.equal("valid" in body, false);
  assert.equal("verified" in body, false);
});
