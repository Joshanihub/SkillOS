import assert from "node:assert/strict";
import test from "node:test";
import { PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD, toPublicCommunityAggregate } from "./community-public-aggregates";

test("suppresses counts below the public privacy threshold", () => {
  assert.equal(toPublicCommunityAggregate(0), null);
  assert.equal(toPublicCommunityAggregate(PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD - 1), null);
});

test("publishes counts at or above the threshold", () => {
  assert.equal(toPublicCommunityAggregate(PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD), PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD);
  assert.equal(toPublicCommunityAggregate(PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD + 1), PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD + 1);
});

test("rejects invalid aggregate counts", () => {
  assert.throws(() => toPublicCommunityAggregate(-1), RangeError);
  assert.throws(() => toPublicCommunityAggregate(1.5), RangeError);
  assert.throws(() => toPublicCommunityAggregate(Number.POSITIVE_INFINITY), RangeError);
});
