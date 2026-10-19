import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "./route";

test("legacy manual plan endpoint refuses to modify billing subscription state", async () => {
  const response = await POST();
  assert.equal(response.status, 410);
  assert.equal((await response.json()).code, "BILLING_STATE_IMMUTABLE_HERE");
});
