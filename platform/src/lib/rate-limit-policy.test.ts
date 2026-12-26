import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MCP_RATE_LIMIT_PER_MINUTE,
  resolveMcpRateLimitPerMinute,
  shouldRejectRateLimitedRequest,
} from "./rate-limit-policy";

test("rejects a request after the rate limit is exhausted", () => {
  assert.equal(shouldRejectRateLimitedRequest({ success: false }), true);
});

test("allows a request while rate-limit capacity remains", () => {
  assert.equal(shouldRejectRateLimitedRequest({ success: true }), false);
});

test("resolveMcpRateLimitPerMinute enforces 60/min on Vercel and non-loopback callers", () => {
  const overrideEnv = { SKILLOS_CONFORMANCE_MCP_RATE_LIMIT: "240" };
  assert.equal(
    resolveMcpRateLimitPerMinute({ clientIp: "127.0.0.1", hostname: "127.0.0.1", env: overrideEnv }),
    240,
  );
  assert.equal(
    resolveMcpRateLimitPerMinute({ clientIp: "127.0.0.1", hostname: "127.0.0.1", env: { ...overrideEnv, VERCEL: "1" } }),
    DEFAULT_MCP_RATE_LIMIT_PER_MINUTE,
  );
  assert.equal(
    resolveMcpRateLimitPerMinute({ clientIp: "127.0.0.1", hostname: "127.0.0.1", env: { ...overrideEnv, VERCEL_ENV: "production" } }),
    DEFAULT_MCP_RATE_LIMIT_PER_MINUTE,
  );
  assert.equal(
    resolveMcpRateLimitPerMinute({ clientIp: "203.0.113.10", hostname: "127.0.0.1", env: overrideEnv }),
    DEFAULT_MCP_RATE_LIMIT_PER_MINUTE,
  );
  assert.equal(
    resolveMcpRateLimitPerMinute({ clientIp: "127.0.0.1", hostname: "founderskillos.xyz", env: overrideEnv }),
    DEFAULT_MCP_RATE_LIMIT_PER_MINUTE,
  );
});
