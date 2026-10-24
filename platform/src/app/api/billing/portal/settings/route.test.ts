import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET, PATCH } from "./route";

test("billing portal settings reject unauthenticated reads", async () => {
  const response = await GET();
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "UNAUTHORIZED");
});

test("billing portal settings reject unauthenticated writes before storage access", async () => {
  const response = await PATCH(new NextRequest("http://localhost:3000/api/billing/portal/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ preferences: { quotaWarningEmail: false } }),
  }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "UNAUTHORIZED");
});
