import assert from "node:assert/strict";
import test from "node:test";
import {
  getUserSettingsQueryKey,
  getUserSettingsQueryPolicy,
  USER_SETTINGS_STALE_TIME_MS,
} from "./user-settings-query-policy";

test("settings cache is scoped to the authenticated user", () => {
  assert.deepEqual(getUserSettingsQueryKey("user-a"), ["user", "user-a", "settings"]);
  assert.notDeepEqual(getUserSettingsQueryKey("user-a"), getUserSettingsQueryKey("user-b"));
});

test("settings reads use bounded freshness and avoid automatic retries or focus refetches", () => {
  assert.deepEqual(getUserSettingsQueryPolicy(), {
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  assert.equal(USER_SETTINGS_STALE_TIME_MS, 300_000);
});
