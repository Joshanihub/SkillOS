import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("quorum listing does not disclose proposals to anonymous callers", async () => {
  const response = await GET(new NextRequest("https://skillos.example/api/agent-passport/quorum"));

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.code, "FORBIDDEN");
});

test("quorum proposal creation rejects anonymous callers before parsing or persisting input", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/quorum", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      capability: "financial.transfer",
      resource: "account:payroll",
      intent: "test request",
      requiredSignatures: 1,
    }),
  }));

  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.code, "FORBIDDEN");
  assert.equal("success" in body, false);
});
