import assert from "node:assert/strict";
import test from "node:test";
import { classifyPublicSkillCatalogCount, isPublicSkillCatalogProbeDegraded } from "./health-catalog";

test("public skill catalog is available when at least one ordinary skill is visible", () => {
  assert.equal(classifyPublicSkillCatalogCount(1), "available");
  assert.equal(classifyPublicSkillCatalogCount(54), "available");
});

test("public skill catalog is empty when the query succeeds with no visible rows", () => {
  assert.equal(classifyPublicSkillCatalogCount(0), "empty");
});

test("public skill catalog is unavailable for failed or invalid counts", () => {
  assert.equal(classifyPublicSkillCatalogCount(null), "unavailable");
  assert.equal(classifyPublicSkillCatalogCount(-1), "unavailable");
  assert.equal(classifyPublicSkillCatalogCount(Number.NaN), "unavailable");
});

test("an empty catalog is visible as a data state but does not mark infrastructure health degraded", () => {
  assert.equal(isPublicSkillCatalogProbeDegraded("empty"), false);
  assert.equal(isPublicSkillCatalogProbeDegraded("available"), false);
  assert.equal(isPublicSkillCatalogProbeDegraded("unavailable"), true);
});
