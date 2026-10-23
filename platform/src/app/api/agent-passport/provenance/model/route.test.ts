import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";

test("model provenance list does not publish seeded or self-certified model claims", async () => {
  const response = await GET(new NextRequest("https://skillos.example/api/agent-passport/provenance/model"));

  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: "Independent model provenance verification is not configured. No model is certified by this endpoint.",
    code: "MODEL_PROVENANCE_UNAVAILABLE",
  });
});

test("model provenance verification cannot return a positive result from a caller-supplied digest", async () => {
  const response = await GET(new NextRequest(
    "https://skillos.example/api/agent-passport/provenance/model?modelId=claude-3-7-sonnet-20250219&digest=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ));

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, "MODEL_PROVENANCE_UNAVAILABLE");
  assert.equal("verified" in body, false);
  assert.equal("model" in body, false);
});
