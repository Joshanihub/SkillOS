import assert from "node:assert/strict";
import test from "node:test";
import { mergeMarketplaceUpdates, type SectionUpdate } from "./section-updates";

const update = (id: string, minutesAgo: number): SectionUpdate => ({
  id,
  title: id,
  description: id,
  createdAt: new Date(Date.UTC(2026, 9, 20, 12, -minutesAgo)),
});

test("marketplace feed merges skills, connectors, and workflows newest first", () => {
  const merged = mergeMarketplaceUpdates([
    [update("skill", 20)],
    [update("connector", 5)],
    [update("workflow", 10)],
  ], 3);

  assert.deepEqual(merged.map(({ id }) => id), ["connector", "workflow", "skill"]);
});

test("marketplace feed applies one global limit across all sources", () => {
  const merged = mergeMarketplaceUpdates([
    [update("skill", 1), update("skill-2", 4)],
    [update("connector", 2), update("connector-2", 5)],
    [update("workflow", 3)],
  ], 3);

  assert.deepEqual(merged.map(({ id }) => id), ["skill", "connector", "workflow"]);
});

test("marketplace feed rejects unsafe limits", () => {
  assert.throws(() => mergeMarketplaceUpdates([], 0), RangeError);
  assert.throws(() => mergeMarketplaceUpdates([], 11), RangeError);
});
