import assert from "node:assert/strict";
import test from "node:test";

import { resolveUserApiCaller } from "./user-api-auth";

const apiRequest = (authorization?: string) => new Request("https://skillos.example/api/connectors", {
  headers: authorization === undefined ? undefined : { authorization },
});

test("resolves session and API-key owners without changing the caller scope", async () => {
  const session = await resolveUserApiCaller(apiRequest(), {
    resolveSession: async () => ({ user: { id: "session-owner" } }),
  });
  const key = await resolveUserApiCaller(apiRequest("Bearer sk-os-key"), {
    resolveApiKey: async () => ({ valid: true, userId: "key-owner", scope: "read_only" }),
  });

  assert.deepEqual(session, { ok: true, caller: { userId: "session-owner", scope: "session" } });
  assert.deepEqual(key, { ok: true, caller: { userId: "key-owner", scope: "read_only" } });
});

test("allows anonymous reads only when explicitly requested and reports unknown state separately", async () => {
  const result = await resolveUserApiCaller(apiRequest(), {
    allowAnonymous: true,
    resolveSession: async () => null,
  });
  const denied = await resolveUserApiCaller(apiRequest(), { resolveSession: async () => null });

  assert.deepEqual(result, { ok: true, caller: null });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.status, 401);
});

test("does not fall back from a bad bearer token to a browser session", async () => {
  let sessionLookups = 0;
  const result = await resolveUserApiCaller(apiRequest("Bearer invalid"), {
    resolveApiKey: async () => ({ valid: false }),
    resolveSession: async () => {
      sessionLookups++;
      return { user: { id: "browser-owner" } };
    },
  });

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 401);
  assert.equal(sessionLookups, 0);
});

test("requires full API-key scope for provider probes and credential mutations", async () => {
  const readOnlyResult = await resolveUserApiCaller(apiRequest("Bearer read-only"), {
    requiredScope: "write",
    resolveApiKey: async () => ({ valid: true, userId: "owner", scope: "read_only" }),
  });
  const fullResult = await resolveUserApiCaller(apiRequest("Bearer full"), {
    requiredScope: "write",
    resolveApiKey: async () => ({ valid: true, userId: "owner", scope: "full" }),
  });

  assert.equal(readOnlyResult.ok, false);
  if (!readOnlyResult.ok) assert.equal(readOnlyResult.code, "INSUFFICIENT_KEY_SCOPE");
  assert.deepEqual(fullResult, { ok: true, caller: { userId: "owner", scope: "full" } });
});

test("fails closed when authorization storage is unavailable", async () => {
  const result = await resolveUserApiCaller(apiRequest("Bearer key"), {
    resolveApiKey: async () => { throw new Error("database details must not escape"); },
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 503);
    assert.equal(result.error.includes("database details"), false);
  }
});
