import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { DELETE, GET } from "./route";

test("delegation list refuses unauthenticated callers", async () => {
  const response = await GET();
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});

test("delegation revocation refuses unauthenticated callers", async () => {
  const response = await DELETE(new NextRequest("http://localhost:3000/api/user/delegations", { method: "DELETE", body: JSON.stringify({ id: "delegation" }) }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "AUTH_REQUIRED");
});
