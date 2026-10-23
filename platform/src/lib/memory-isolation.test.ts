import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getApiKeyCacheKey, parseApiKeyCacheResult } from "./api-key-cache";
import { canUserReadMemoryRecord, getMemoryReadWhere } from "./memory-access";
import { getCursorPage } from "./memory-cursor-page";

describe("memory visibility, API-key cache parsing, and cursor paging", () => {
  test("memory scope allows the owner and global seeds, but rejects other tenant records", () => {
    const ownerId = "user_alpha_123";
    assert.deepEqual(getMemoryReadWhere(ownerId), {
      OR: [
        { userId: ownerId },
        { userId: null, isSeeded: true },
      ],
    });

    assert.equal(canUserReadMemoryRecord({ userId: ownerId, isSeeded: false }, ownerId), true);
    assert.equal(canUserReadMemoryRecord({ userId: "user_beta_999", isSeeded: false }, ownerId), false);
    assert.equal(canUserReadMemoryRecord({ userId: null, isSeeded: true }, ownerId), true);
    assert.equal(canUserReadMemoryRecord({ userId: null, isSeeded: false }, ownerId), false);
    assert.equal(canUserReadMemoryRecord({ userId: "user_beta_999", isSeeded: true }, ownerId), false);
  });

  test("API key cache uses a namespaced key and parses the real positive cache contract", () => {
    const payload = {
      valid: true,
      userId: "user-fast-caller",
      role: "user",
      plan: "pro",
      orgId: "org-fast-team",
      scope: "full",
      keyId: "key-id-fast-123",
      founderAccess: false,
      expiresAt: "2026-12-01T00:00:00.000Z",
    };

    assert.equal(getApiKeyCacheKey("sha256-hash"), "auth:apikey:sha256-hash");
    assert.deepEqual(parseApiKeyCacheResult(JSON.stringify(payload)), payload);
  });

  test("API key cache rejects malformed positive entries and treats negative entries as ownerless", () => {
    assert.equal(parseApiKeyCacheResult("not-json"), null);
    assert.equal(parseApiKeyCacheResult(JSON.stringify({ valid: true, plan: "pro" })), null);
    assert.equal(parseApiKeyCacheResult(JSON.stringify({
      valid: true,
      userId: "user-a",
      role: "user",
      plan: "unknown-plan",
      orgId: null,
      scope: "full",
      keyId: "key-a",
    })), null);
    assert.deepEqual(parseApiKeyCacheResult(JSON.stringify({ valid: false, userId: "must-not-escape" })), { valid: false });
  });

  test("cursor paging returns a bounded page and the first unreturned record as next cursor", () => {
    const rows = Array.from({ length: 25 }, (_, index) => ({ id: `record_${index + 1}` }));
    const firstPage = getCursorPage(rows.slice(0, 11), 10);
    const secondPage = getCursorPage(rows.slice(10, 21), 10);
    const finalPage = getCursorPage(rows.slice(20), 10);

    assert.deepEqual(firstPage, { records: rows.slice(0, 10), nextCursor: "record_11" });
    assert.deepEqual(secondPage, { records: rows.slice(10, 20), nextCursor: "record_21" });
    assert.deepEqual(finalPage, { records: rows.slice(20), nextCursor: null });
    assert.deepEqual(getCursorPage([], 10), { records: [], nextCursor: null });
    assert.throws(() => getCursorPage(rows, 0), RangeError);
  });
});
