import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("approval request refuses unauthenticated calls before persistence", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/approvals/request", { method: "POST", headers: { "Idempotency-Key": "stable-request-key" }, body: JSON.stringify({}) }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});
