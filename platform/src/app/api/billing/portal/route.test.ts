import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { POST as createPortalSession } from "./route";

test("POST /api/billing/portal rejects unauthenticated access with 401", async () => {
  const req = new NextRequest("http://localhost:3000/api/billing/portal", {
    method: "POST",
  });
  const res = await createPortalSession(req);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.code, "UNAUTHORIZED");
});
