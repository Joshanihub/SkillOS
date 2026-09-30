import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET as getPortalDashboard } from "./route";

// NOTE: This test is marked as skipped because auth() requires a full Next.js request context.
// It will be tested via integration tests or when running in Next.js app context.
test.skip("GET /api/billing/portal rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/billing/portal", {
    method: "GET",
  });
  const res = await getPortalDashboard(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHORIZED");
});
