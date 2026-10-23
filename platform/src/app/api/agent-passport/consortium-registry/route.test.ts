import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("consortium trustee and policy state is not disclosed to anonymous callers", async () => {
  const response = await GET(new NextRequest("https://skillos.example/api/agent-passport/consortium-registry?consortiumId=example"));
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.code, "FORBIDDEN");
  assert.equal("trustees" in body, false);
  assert.equal("policies" in body, false);
});

test("consortium policy writes are not accepted from anonymous callers", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/consortium-registry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set", consortiumId: "attacker", name: "Attacker" }),
  }));
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.code, "FORBIDDEN");
  assert.equal("success" in body, false);
});
