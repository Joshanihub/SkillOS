import assert from "node:assert/strict";
import test from "node:test";
import { getChangelogEntryHref } from "./changelog-links";

test("published changelog entry links resolve to their encoded detail route", () => {
  assert.equal(getChangelogEntryHref("clx-entry-1"), "/changelog/clx-entry-1");
  assert.equal(getChangelogEntryHref("entry/with space"), "/changelog/entry%2Fwith%20space");
});
