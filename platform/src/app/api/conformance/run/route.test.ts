import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "./route";

test("conformance route returns unverified declaration receipt even when every client claim is true", async () => {
  const response = await POST(new NextRequest("https://skillos.test/api/conformance/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      toolName: "sample-tool",
      authRequirement: "session",
      sideEffectClass: "financial",
      hasEvidence: true,
      handlesUnavailable: true,
      recordsPolicy: true,
    }),
  }));
  const receipt = await response.json();

  assert.equal(response.status, 200);
  assert.equal(receipt.overallStatus, "UNVERIFIED");
  assert.equal(receipt.metrics.conformanceScore, null);
  assert.equal(receipt.evidence.executionAttempted, false);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("conformance route rejects unknown fields rather than silently ignoring claims", async () => {
  const response = await POST(new NextRequest("https://skillos.test/api/conformance/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ toolName: "sample-tool", productionVerified: true }),
  }));

  assert.equal(response.status, 400);
});

test("conformance route enforces its request payload size bound", async () => {
  const response = await POST(new NextRequest("https://skillos.test/api/conformance/run", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": "9000" },
    body: "{}",
  }));

  assert.equal(response.status, 413);
});
