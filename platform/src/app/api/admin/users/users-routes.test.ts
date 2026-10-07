import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as getUsers } from "./route";
import { GET as exportUsers, escapeCsvField } from "./export/route";

test("GET /api/admin/users rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/admin/users");
  const res = await getUsers(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHENTICATED");
});

test("GET /api/admin/users/export rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/admin/users/export");
  const res = await exportUsers(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHENTICATED");
});

test("escapeCsvField neutralizes Excel formula injection characters", () => {
  assert.equal(escapeCsvField("=cmd|' /C calc'!A0"), "\"'=cmd|' /C calc'!A0\"");
  assert.equal(escapeCsvField("+1234567"), "\"'+1234567\"");
  assert.equal(escapeCsvField("-20+5"), "\"'-20+5\"");
  assert.equal(escapeCsvField("@SUM(A1:A10)"), "\"'@SUM(A1:A10)\"");
  assert.equal(escapeCsvField("\tDDE"), "\"'\tDDE\"");
});

test("escapeCsvField applies RFC 4180 quotes for commas, quotes, and newlines", () => {
  assert.equal(escapeCsvField('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvField("Line 1\nLine 2"), '"Line 1\nLine 2"');
  assert.equal(escapeCsvField(""), '""');
  assert.equal(escapeCsvField("safe-user"), "safe-user");
});
