import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { handleGetAttribution } from "./route";

const makeReq = () =>
  new NextRequest("http://localhost:3000/api/admin/analytics/attribution");

test("GET /api/admin/analytics/attribution — 401 for unauthenticated (no session)", async () => {
  const res = await handleGetAttribution(makeReq(), null);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.equal(body.error, "Authentication required");
});

test("GET /api/admin/analytics/attribution — 403 for authenticated user role", async () => {
  const res = await handleGetAttribution(makeReq(), {
    user: { role: "user" },
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, "Forbidden: operator access required");
});

test("GET /api/admin/analytics/attribution — 403 for authenticated pro role", async () => {
  const res = await handleGetAttribution(makeReq(), {
    user: { role: "pro" },
  });
  assert.equal(res.status, 403);
});
