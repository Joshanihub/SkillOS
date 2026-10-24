import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "./route";

test("GET /api/health - returns sanitized operational status without leaking DB metrics to anonymous callers", async () => {
  const res = await GET(new NextRequest("http://localhost:3000/api/health"));
  assert.equal([200, 207, 503].includes(res.status), true);

  const json = await res.json();
  if (res.status === 200) {
    assert.equal(json.status, "healthy");
    assert.equal(json.database, "connected");
    assert.equal(typeof json.timestamp, "string");
    // Public responses must NEVER leak internal table counts to anonymous callers
    assert.equal("skillCount" in json, false);
    assert.equal("memoryRecords" in json, false);
    assert.equal("mcpRuntimeFailureReason" in json, false);
  } else if (res.status === 207) {
    assert.equal(json.status, "degraded");
    assert.equal(Array.isArray(json.degradedServices), true);
    assert.equal("skillCount" in json, false);
    assert.equal("memoryRecords" in json, false);
    assert.equal("mcpRuntimeFailureReason" in json, false);
  } else {
    assert.equal(json.status, "degraded");
    assert.equal(json.database, "unavailable");
    assert.equal(json.code, "DATABASE_UNAVAILABLE");
    assert.equal("mcpRuntimeFailureReason" in json, false);
  }
});
