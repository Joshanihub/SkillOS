import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("deployment registry refuses unauthenticated reads", async () => {
  const response = await GET();
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});

test("deployment registry refuses unauthenticated submissions before storing a constitution", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/deployments", { method: "POST", body: JSON.stringify({}) }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});
