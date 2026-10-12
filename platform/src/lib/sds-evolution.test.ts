import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSemVer, evaluateSdsCompatibility } from "./sds-evolution";

test("sds-evolution - parses semantic version strings predictably", () => {
  assert.deepEqual(parseSemVer("1.1.0"), { major: 1, minor: 1, patch: 0 });
  assert.deepEqual(parseSemVer("v1.2.4"), { major: 1, minor: 2, patch: 4 });
  assert.deepEqual(parseSemVer("1.1"), { major: 1, minor: 1, patch: 0 });
  assert.equal(parseSemVer("invalid"), null);
});

test("sds-evolution - exact standard version is fully COMPATIBLE", () => {
  const result = evaluateSdsCompatibility("1.1.0", "1.1.0");
  assert.equal(result.status, "COMPATIBLE");
  assert.equal(result.isActivatable, true);
  assert.equal(result.marketplaceVisible, true);
  assert.equal(result.requiresUpdate, false);
});

test("sds-evolution - minor update within 90 days enters GRACE_PERIOD", () => {
  const releaseDate = new Date("2026-09-01T00:00:00Z");
  const testDate = new Date("2026-10-01T00:00:00Z"); // 30 days later

  const result = evaluateSdsCompatibility("1.1.0", "1.2.0", releaseDate, testDate);
  assert.equal(result.status, "GRACE_PERIOD");
  assert.equal(result.isActivatable, true);
  assert.equal(result.marketplaceVisible, true);
  assert.equal(result.requiresUpdate, true);
  assert.equal(typeof result.graceDaysRemaining, "number");
  assert.equal(result.graceDaysRemaining! > 0, true);
});

test("sds-evolution - minor update past 90 days enters PROVISIONAL state", () => {
  const releaseDate = new Date("2026-05-01T00:00:00Z");
  const testDate = new Date("2026-09-20T00:00:00Z"); // > 140 days later

  const result = evaluateSdsCompatibility("1.1.0", "1.2.0", releaseDate, testDate);
  assert.equal(result.status, "PROVISIONAL");
  assert.equal(result.isActivatable, true);
  assert.equal(result.marketplaceVisible, false); // Hidden from default marketplace
  assert.equal(result.requiresUpdate, true);
  assert.equal(result.graceDaysRemaining, 0);
});

test("sds-evolution - major version discrepancy triggers MIGRATION_REQUIRED", () => {
  const result = evaluateSdsCompatibility("1.1.0", "2.0.0");
  assert.equal(result.status, "MIGRATION_REQUIRED");
  assert.equal(result.isActivatable, false);
  assert.equal(result.marketplaceVisible, false);
  assert.equal(result.requiresUpdate, true);
});
