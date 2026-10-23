import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("kill-switch status does not disclose operational state to anonymous callers", async () => {
  const response = await GET(new NextRequest("https://skillos.example/api/agent-passport/kill-switch"));

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).code, "FORBIDDEN");
});

test("kill-switch mutations do not accept anonymous requests", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/kill-switch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope: "GLOBAL", target: "*", reason: "test" }),
  }));

  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "FORBIDDEN");
});
