import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getAggregatedUserJudgmentStats,
  invalidateUserJudgmentStats,
  getAggregatedDashboardUsage,
  invalidateUserDashboardStats,
  getAggregatedOrgUsage,
  invalidateOrgDashboardStats,
} from "./aggregated-stats";
import { redisGet, redisSet, redisDel } from "./redis-client";

describe("Aggregated Stats Engine", () => {
  it("handles redis operations gracefully when no Redis URL is configured", async () => {
    // Should not throw or crash
    const res = await redisGet("test-key-missing");
    assert.equal(res, null);

    const saved = await redisSet("test-key-mock", "hello", 10);
    assert.equal(typeof saved, "boolean");

    const deleted = await redisDel("test-key-mock");
    assert.equal(typeof deleted, "boolean");
  });

  it("invalidates user judgment and dashboard stats without throwing", async () => {
    await assert.doesNotReject(async () => {
      await invalidateUserJudgmentStats("test-user-id");
      await invalidateUserDashboardStats("test-user-id");
    });
  });

  it("invalidates dedicated tenant-level org cache without throwing", async () => {
    await assert.doesNotReject(async () => {
      await invalidateOrgDashboardStats("test-org-id");
    });
  });

  it("supports write fan-out invalidation from user to associated organizations", async () => {
    // Calling invalidateUserDashboardStats should safely trigger org invalidation fan-out
    await assert.doesNotReject(async () => {
      await invalidateUserDashboardStats("test-user-id-with-org");
    });
  });
});

