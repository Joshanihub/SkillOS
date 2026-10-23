import assert from "node:assert/strict";
import test from "node:test";
import { canonicalEvidenceReceiptPayload, verifyEvidenceReceiptSignature } from "./evidence-receipt-signature";
import { generateKeyPair, signPayload } from "./crypto";
import type { EvidenceReceipt } from "./types";

function makeReceipt(): EvidenceReceipt {
  return {
    id: "db-row-id",
    receiptId: "rcpt_example",
    signingKeyId: "key_example",
    decisionId: "dec_example",
    passportJti: "jti_example",
    policyHash: "policy-hash",
    capability: "repository.write",
    resource: "repository:org/project",
    requestFingerprint: "request-hash",
    requestMethod: "POST",
    requestPath: "/v1/repository/commit",
    modelId: "model-a",
    modelProvider: "provider-a",
    modelConfigHash: "config-hash",
    resultArtifactHash: "result-hash",
    resultSize: 128,
    approvalId: "approval-example",
    outcome: "COMPLETED",
    outcomeReason: "Adapter reported completion",
    errorCode: undefined,
    cost: { currency: "USD", amount: "0.01" },
    startedAt: "2026-10-22T10:00:00.000Z",
    completedAt: "2026-10-22T10:00:02.000Z",
    durationMs: 2000,
    signature: "",
    createdAt: "2026-10-22T10:00:02.100Z",
    recordSource: "SERVER_SIDE_ADAPTER_ASSERTION",
    recordedByUserId: undefined,
  };
}

test("evidence receipt signature verifies complete exported fields", async () => {
  const keyPair = await generateKeyPair("key_example");
  const receipt = makeReceipt();
  receipt.signature = await signPayload(canonicalEvidenceReceiptPayload(receipt), keyPair.privateKey);

  assert.equal(await verifyEvidenceReceiptSignature(receipt, keyPair.publicKey), true);
});

test("evidence receipt signature rejects modified fields and another public key", async () => {
  const keyPair = await generateKeyPair("key_example");
  const otherKeyPair = await generateKeyPair("key_other");
  const receipt = makeReceipt();
  receipt.signature = await signPayload(canonicalEvidenceReceiptPayload(receipt), keyPair.privateKey);

  assert.equal(await verifyEvidenceReceiptSignature({ ...receipt, outcome: "FAILED" }, keyPair.publicKey), false);
  assert.equal(await verifyEvidenceReceiptSignature(receipt, otherKeyPair.publicKey), false);
});

test("evidence receipt signature rejects legacy hash-shaped and malformed signatures", async () => {
  const keyPair = await generateKeyPair("key_example");
  const receipt = makeReceipt();

  assert.equal(await verifyEvidenceReceiptSignature({ ...receipt, signature: "a".repeat(64) }, keyPair.publicKey), false);
  assert.equal(await verifyEvidenceReceiptSignature({ ...receipt, signature: "bad" }, keyPair.publicKey), false);
  assert.equal(await verifyEvidenceReceiptSignature(receipt, new Uint8Array(8)), false);
});
