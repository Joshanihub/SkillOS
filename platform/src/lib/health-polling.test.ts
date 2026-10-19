import assert from "node:assert/strict";
import test from "node:test";
import {
  DEGRADED_POLL_INTERVAL_MS,
  getHealthPollInterval,
  HEALTHY_POLL_INTERVAL_MS,
} from "./health-polling";

test("healthy services use the lower-frequency poll interval", () => {
  assert.equal(getHealthPollInterval("healthy"), HEALTHY_POLL_INTERVAL_MS);
  assert.equal(HEALTHY_POLL_INTERVAL_MS, 300_000);
});

test("unknown and degraded states keep a bounded recovery poll", () => {
  assert.equal(getHealthPollInterval("degraded"), DEGRADED_POLL_INTERVAL_MS);
  assert.equal(getHealthPollInterval(undefined), DEGRADED_POLL_INTERVAL_MS);
  assert.equal(DEGRADED_POLL_INTERVAL_MS, 60_000);
});
