import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "./route";

test("GET /api/user/data-export rejects unauthenticated requests", async () => {
  const response = await GET();
  assert.equal(response.status, 401);
  const body = await response.json() as { error?: { code?: string } };
  assert.equal(body.error?.code, "UNAUTHORIZED");
});
