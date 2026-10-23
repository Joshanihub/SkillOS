import assert from "node:assert/strict";
import test from "node:test";
import { canUserReadMemoryRecord, getMemoryReadWhere } from "./memory-access";

test("memory read scope includes owner rows and only unowned seeded rows", () => {
  assert.deepEqual(getMemoryReadWhere("user-alpha"), {
    OR: [
      { userId: "user-alpha" },
      { userId: null, isSeeded: true },
    ],
  });

  const rows = [
    { id: "owner", userId: "user-alpha", isSeeded: false },
    { id: "other-owner", userId: "user-beta", isSeeded: false },
    { id: "global-seed", userId: null, isSeeded: true },
    { id: "unowned-private", userId: null, isSeeded: false },
    { id: "other-owner-seeded", userId: "user-beta", isSeeded: true },
  ];

  const visibleIds = rows
    .filter(({ userId, isSeeded }) => canUserReadMemoryRecord({ userId, isSeeded }, "user-alpha"))
    .map(({ id }) => id);

  assert.deepEqual(visibleIds, ["owner", "global-seed"]);
});

test("memory reads without an owner are restricted to explicit global seeds", () => {
  assert.deepEqual(getMemoryReadWhere(), { userId: null, isSeeded: true });
  assert.equal(canUserReadMemoryRecord({ userId: null, isSeeded: true }), true);
  assert.equal(canUserReadMemoryRecord({ userId: null, isSeeded: false }), false);
  assert.equal(canUserReadMemoryRecord({ userId: "user-alpha", isSeeded: true }), false);
});
