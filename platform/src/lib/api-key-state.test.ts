import assert from "node:assert/strict";
import { test } from "node:test";
import { activeApiKeyUserWhere, activeApiKeyWhere, isApiKeyExpired } from "./api-key-state";

test("API key expiry treats no expiry and future expiry as active", () => {
  const now = new Date("2026-10-24T12:00:00.000Z");
  assert.equal(isApiKeyExpired(null, now), false);
  assert.equal(isApiKeyExpired(undefined, now), false);
  assert.equal(isApiKeyExpired(new Date("2026-10-24T12:00:00.001Z"), now), false);
});

test("API key expiry denies the exact boundary, past, and malformed timestamps", () => {
  const now = new Date("2026-10-24T12:00:00.000Z");
  assert.equal(isApiKeyExpired(new Date(now), now), true);
  assert.equal(isApiKeyExpired("2026-10-24T11:59:59.999Z", now), true);
  assert.equal(isApiKeyExpired("not-a-timestamp", now), true);
});

test("active API key query excludes revoked and expired keys while retaining non-expiring keys", () => {
  const now = new Date("2026-10-24T12:00:00.000Z");
  assert.deepEqual(activeApiKeyWhere("user_123", now), {
    userId: "user_123",
    revokedAt: null,
    OR: [
      { expiresAt: null },
      { expiresAt: { gt: now } },
    ],
  });
});

test("cached API key owner lookup rechecks revocation and expiry in the database", () => {
  const now = new Date("2026-10-24T12:00:00.000Z");
  assert.deepEqual(activeApiKeyUserWhere("user_123", "key_456", now), {
    id: "user_123",
    apiKeys: {
      some: {
        id: "key_456",
        revokedAt: null,
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: now } },
        ],
      },
    },
  });
});
