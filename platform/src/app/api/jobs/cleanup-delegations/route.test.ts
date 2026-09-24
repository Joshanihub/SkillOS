import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("delegation cleanup rejects calls without worker proof before querying storage", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/jobs/cleanup-delegations", { method: "POST" }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});
