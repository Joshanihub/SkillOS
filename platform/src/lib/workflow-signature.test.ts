import assert from "node:assert/strict";
import test from "node:test";
import { matchesGitHubSignature, signGitHubPayload } from "./workflow-signature";

test("accepts a valid GitHub SHA-256 signature", () => {
  const payload = '{"action":"opened"}';
  assert.equal(matchesGitHubSignature(payload, "test-secret", signGitHubPayload(payload, "test-secret")), true);
});

test("rejects missing, invalid, and mismatched signatures", () => {
  assert.equal(matchesGitHubSignature("payload", "test-secret", null), false);
  assert.equal(matchesGitHubSignature("payload", "test-secret", "sha256=bad"), false);
  assert.equal(matchesGitHubSignature("payload", "other-secret", signGitHubPayload("payload", "test-secret")), false);
});
