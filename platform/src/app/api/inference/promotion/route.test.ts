import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "./route";

test("promotion endpoint stays unavailable instead of trusting client-submitted benchmark metrics", async () => {
  const response = await POST();
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.code, "PROMOTION_EVIDENCE_UNAVAILABLE");
  assert.match(body.error, /Client-submitted metrics cannot establish/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
