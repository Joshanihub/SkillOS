import assert from "node:assert/strict";
import { test } from "node:test";
import { markUpdateEventsRead } from "./update-event-state";

test("markUpdateEventsRead updates existing states and inserts missing states", async () => {
  const updates: unknown[] = [];
  const inserts: unknown[] = [];
  const client = {
    updateEvent: { findMany: async () => [{ id: "event-a" }, { id: "event-b" }] },
    userUpdateState: {
      updateMany: async (args: unknown) => { updates.push(args); return { count: 1 }; },
      createMany: async (args: unknown) => { inserts.push(args); return { count: 1 }; },
    },
  } as never;
  const readAt = new Date("2026-10-22T10:00:00Z");

  const changed = await markUpdateEventsRead(client, "user-1", ["skills", "changelog"], readAt);

  assert.equal(changed, 2);
  assert.equal(updates.length, 1);
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0], {
    data: [
      { userId: "user-1", eventId: "event-a", seenAt: readAt, readAt },
      { userId: "user-1", eventId: "event-b", seenAt: readAt, readAt },
    ],
    skipDuplicates: true,
  });
});

test("markUpdateEventsRead does not write when there are no matching sections or events", async () => {
  let writes = 0;
  const client = {
    updateEvent: { findMany: async () => [] },
    userUpdateState: {
      updateMany: async () => { writes++; return { count: 0 }; },
      createMany: async () => { writes++; return { count: 0 }; },
    },
  } as never;

  assert.equal(await markUpdateEventsRead(client, "user-1", [], new Date()), 0);
  assert.equal(await markUpdateEventsRead(client, "user-1", ["skills"], new Date()), 0);
  assert.equal(writes, 0);
});
