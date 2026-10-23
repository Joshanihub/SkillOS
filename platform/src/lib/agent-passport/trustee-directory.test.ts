import assert from "node:assert/strict";
import { test } from "node:test";
import { validateTrusteeEnrollment } from "./trustee-directory";

const validTrustee = {
  did: "did:web:example.test:trustee-1",
  name: "Test Trustee",
  role: "Auditor",
  publicKeyHex: "aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabbcc112233aabb",
  expiresAt: 2_100_000_000,
};

test("trustee enrollment accepts a well-shaped future Ed25519 key record", () => {
  assert.doesNotThrow(() => validateTrusteeEnrollment(validTrustee));
});

test("trustee enrollment rejects the all-zero key that the old UI fallback submitted", () => {
  assert.throws(
    () => validateTrusteeEnrollment({ ...validTrustee, publicKeyHex: "0".repeat(64) }),
    /non-zero 32-byte Ed25519 key/
  );
});

test("trustee enrollment rejects expired keys at the time boundary", () => {
  assert.throws(
    () => validateTrusteeEnrollment({ ...validTrustee, expiresAt: 0 }),
    /future Unix timestamp/
  );
});
