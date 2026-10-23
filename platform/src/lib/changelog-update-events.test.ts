import assert from "node:assert/strict";
import { test } from "node:test";
import { buildChangelogUpdateEvents } from "./changelog-update-events";

const publicEntry = {
  id: "entry-1",
  version: "1.2.3",
  type: "FEATURE",
  title: "New workflow builder",
  description: "The platform now supports workflow authoring.",
  affectedSections: ["workflows", "workflows", " dashboard "],
  visibility: "PUBLIC" as const,
};

test("public changelog events are section-scoped and deduplicated", () => {
  const events = buildChangelogUpdateEvents(publicEntry, "MANUAL", "admin-1");
  assert.deepEqual(events.map((event) => event.section), ["changelog", "workflows", "dashboard"]);
  assert.ok(events.every((event) => event.kind === "NEW"));
  assert.ok(events.every((event) => event.audience === "USER"));
  assert.ok(events.every((event) => event.sourceId === publicEntry.id));
  assert.ok(events.every((event) => event.createdById === "admin-1"));
  assert.ok(events.every((event) => event.href === "/changelog/entry-1"));
});

test("internal changelog entries never produce user update events", () => {
  assert.deepEqual(buildChangelogUpdateEvents({ ...publicEntry, visibility: "INTERNAL" }, "AUTO_SYNC"), []);
});

test("entries without affected sections publish to changelog and map fixes correctly", () => {
  const events = buildChangelogUpdateEvents({ ...publicEntry, type: "FIX", affectedSections: [] }, "AUTO_SYNC");
  assert.equal(events.length, 1);
  assert.equal(events[0]?.section, "changelog");
  assert.equal(events[0]?.kind, "FIXED");
  assert.equal(events[0]?.sourceType, "CHANGELOG_SYNC");
});

test("event text fits the persisted column limits", () => {
  const [event] = buildChangelogUpdateEvents({
    ...publicEntry,
    title: "t".repeat(180),
    description: "s".repeat(8000),
  }, "MANUAL");
  assert.equal(event?.title.length, 120);
  assert.equal(event?.summary.length, 500);
});
