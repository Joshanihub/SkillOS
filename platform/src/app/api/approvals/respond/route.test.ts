import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("approval response refuses unauthenticated calls before resolving anything", async () => {
  const response = await POST(new NextRequest("http://localhost:3000/api/approvals/respond", { method: "POST", body: JSON.stringify({ requestId: "request", approved: true }) }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});
