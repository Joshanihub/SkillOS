import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

test("trustee listing does not disclose the roster to anonymous callers", async () => {
  const response = await GET(new NextRequest("https://skillos.example/api/agent-passport/quorum/trustees"));

  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.code, "FORBIDDEN");
  assert.equal("trustees" in body, false);
  assert.equal("trustee" in body, false);
});

test("trustee enrollment rejects anonymous callers before changing the registry", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/quorum/trustees", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      did: "did:web:attacker.example",
      name: "Attacker",
      role: "Trustee",
      publicKeyHex: "a".repeat(64),
      expiresAt: 2_000_000_000,
    }),
  }));

  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.code, "FORBIDDEN");
  assert.equal("success" in body, false);
});
