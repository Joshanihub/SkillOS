import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "./route";

test("GET /api/health - returns sanitized operational status without leaking DB metrics to anonymous callers", async () => {
  const res = await GET();
  assert.equal(res.status === 200 || res.status === 503, true);

  const json = await res.json();
  if (res.status === 200) {
    assert.equal(json.status, "ok");
    assert.equal(json.database, "connected");
    assert.equal(typeof json.timestamp, "string");
    // Public responses must NEVER leak internal table counts to anonymous callers
    assert.equal("skillCount" in json, false);
    assert.equal("memoryRecords" in json, false);
  } else {
    // REPAIR 7 verification on 503
    assert.equal(json.status, "degraded");
    assert.equal(json.database, "unavailable");
    assert.equal(json.code, "DATABASE_UNAVAILABLE");
  }
});
