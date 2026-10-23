import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("ABAC endpoint does not authorize from caller-supplied identity claims", async () => {
  const response = await POST(new NextRequest("https://skillos.example/api/agent-passport/abac", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      capability: "cloud.deploy",
      resource: "cloud:production",
      context: {
        spiffeId: "spiffe://skillos.corp/ns/platform/sa/attacker",
        mfaAssuranceLevel: "high",
        devicePosture: "healthy",
      },
    }),
  }));

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.code, "ABAC_ENFORCEMENT_UNAVAILABLE");
  assert.equal("allowed" in body, false);
  assert.equal("evaluated" in body, false);
});
