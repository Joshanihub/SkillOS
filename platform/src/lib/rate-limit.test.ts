import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  checkRateLimit,
  getRateLimitHeaders,
  createRateLimitExceededResponse,
  _resetRateLimiter,
} from "./rate-limit";

beforeEach(() => {
  _resetRateLimiter();
});

test("rate-limit - allows requests under the threshold", () => {
  const key = "192.168.1.10";
  const limit = 5;
  const windowMs = 10_000;

  for (let i = 1; i <= limit; i++) {
    const result = checkRateLimit(key, { limit, windowMs });
    assert.equal(result.success, true);
    assert.equal(result.limit, 5);
    assert.equal(result.remaining, limit - i);
    assert.equal(result.retryAfter, 0);
  }
});

test("rate-limit - rejects request when threshold is exceeded", () => {
  const key = "192.168.1.11";
  const limit = 3;
  const windowMs = 5_000;

  // Consume all 3
  checkRateLimit(key, { limit, windowMs });
  checkRateLimit(key, { limit, windowMs });
  checkRateLimit(key, { limit, windowMs });

  // 4th request must fail
  const blocked = checkRateLimit(key, { limit, windowMs });
  assert.equal(blocked.success, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfter > 0, true);

  // Headers must include Retry-After
  const headers = getRateLimitHeaders(blocked);
  assert.equal(headers["X-RateLimit-Limit"], "3");
  assert.equal(headers["X-RateLimit-Remaining"], "0");
  assert.equal(typeof headers["X-RateLimit-Reset"], "string");
  assert.equal(typeof headers["Retry-After"], "string");
});

test("rate-limit - generates RULE 7 compliant HTTP 429 response", async () => {
  const blockedResult = {
    success: false,
    limit: 10,
    remaining: 0,
    reset: Date.now() + 5000,
    retryAfter: 5,
  };

  const response = createRateLimitExceededResponse(blockedResult);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "5");
  assert.equal(response.headers.get("X-RateLimit-Limit"), "10");

  const body = await response.json();
  assert.equal(body.code, "RATE_LIMIT_EXCEEDED");
  assert.equal(typeof body.error, "string");
});

test("rate-limit - isolates different IP addresses / keys", () => {
  const keyA = "client-alpha";
  const keyB = "client-beta";
  const limit = 2;

  checkRateLimit(keyA, { limit });
  checkRateLimit(keyA, { limit });
  const blockedA = checkRateLimit(keyA, { limit });
  assert.equal(blockedA.success, false);

  // keyB has not used quota
  const resultB = checkRateLimit(keyB, { limit });
  assert.equal(resultB.success, true);
  assert.equal(resultB.remaining, 1);
});
