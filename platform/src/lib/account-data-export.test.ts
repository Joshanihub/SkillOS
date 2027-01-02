import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCOUNT_DATA_EXPORT_VERSION, sanitizeExportValue } from "./account-data-export";

test("account export redacts credential-shaped fields recursively", () => {
  const value = sanitizeExportValue({
    name: "Amani",
    accessToken: "secret-token",
    nested: { encryptedConfig: "ciphertext", apiKey: "provider-key", safe: "kept" },
    items: [{ privateKey: "private", credential: "provider-secret", content: "user-authored" }],
  });

  assert.deepEqual(value, {
    name: "Amani",
    accessToken: "[redacted]",
    nested: { encryptedConfig: "[redacted]", apiKey: "[redacted]", safe: "kept" },
    items: [{ privateKey: "[redacted]", credential: "[redacted]", content: "user-authored" }],
  });
});

test("account export version is stable and dates are JSON safe", () => {
  assert.equal(ACCOUNT_DATA_EXPORT_VERSION, "2");
  assert.equal(sanitizeExportValue(new Date("2026-10-25T00:00:00.000Z")), "2026-10-25T00:00:00.000Z");
  assert.equal(sanitizeExportValue(BigInt(42)), "42");
});

test("account export preserves linked provider identifiers while redacting OAuth tokens", () => {
  const value = sanitizeExportValue({
    accounts: [{ provider: "google", providerAccountId: "google-subject-123", access_token: "token" }],
    userAttribution: { utmSource: "search", landingPath: "/signup" },
  });

  assert.deepEqual(value, {
    accounts: [{ provider: "google", providerAccountId: "google-subject-123", access_token: "[redacted]" }],
    userAttribution: { utmSource: "search", landingPath: "/signup" },
  });
});
