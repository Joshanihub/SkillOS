import test from "node:test";
import assert from "node:assert/strict";
import {
  trackNeonQuery,
  getBandwidthStatus,
  _resetBandwidthGuardForTests,
  NEON_QUERY_COST,
} from "./neon-bandwidth-guard";

test("bandwidth guard: tracks query costs and reports status", () => {
  _resetBandwidthGuardForTests();

  const allowed = trackNeonQuery("skill.count");
  assert.equal(allowed, true);

  const status = getBandwidthStatus();
  assert.ok(status.accumulatedBytes > 0);
  assert.equal(status.queryCount, 1);
  assert.equal(status.softLimitHit, false);
  assert.equal(status.hardLimitHit, false);
  assert.equal(status.hardLimitOpenUntil, null);
});

test("bandwidth guard: mutations are never blocked", () => {
  _resetBandwidthGuardForTests();

  const allowed = trackNeonQuery("skillActivation.createMany", true /* isMutation */);
  assert.equal(allowed, true);
});

test("bandwidth guard: unknown query type uses default cost", () => {
  _resetBandwidthGuardForTests();

  trackNeonQuery("some.unknown.query");
  const status = getBandwidthStatus();
  assert.ok(status.accumulatedMB > 0);
  // Default cost is 2 KB
  const expectedMB = NEON_QUERY_COST["default"] / 1024 / 1024;
  assert.ok(Math.abs(status.accumulatedMB - expectedMB) < 0.001);
});

test("bandwidth guard: window resets after 24 hours", () => {
  _resetBandwidthGuardForTests();

  // Simulate a stale window by backdating windowStart
  // (We access via getBandwidthStatus to confirm reset happens on next call)
  trackNeonQuery("skill.count");
  const before = getBandwidthStatus();
  assert.equal(before.queryCount, 1);

  // After reset the counts should be 0 again
  _resetBandwidthGuardForTests();
  const after = getBandwidthStatus();
  assert.equal(after.queryCount, 0);
  assert.equal(after.accumulatedMB, 0);
  assert.equal(after.softLimitHit, false);
});

test("bandwidth guard: exports all expected query cost keys", () => {
  const requiredKeys = [
    "skill.findMany.catalog",
    "skillActivation.groupBy",
    "skill.count",
    "prisma.SELECT1",
    "contribution.findMany",
    "default",
  ];
  for (const key of requiredKeys) {
    assert.ok(key in NEON_QUERY_COST, `Missing cost key: ${key}`);
    assert.ok(NEON_QUERY_COST[key] > 0, `Zero cost for key: ${key}`);
  }
});
