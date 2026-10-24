import assert from "node:assert/strict";
import { test } from "node:test";
import { authorizeKnowledgeAdministrator } from "./knowledge-api-auth";

const requestWithKey = (key: string) => new Request("https://skillos.example/api/knowledge", {
  headers: { authorization: `Bearer ${key}` },
});

test("knowledge reads accept a read-only key for an active administrator", async () => {
  const result = await authorizeKnowledgeAdministrator(requestWithKey("read-key"), "read", {
    resolveApiKey: async () => ({ valid: true, userId: "admin-user", scope: "read_only" }),
    findUser: async () => ({ accountStatus: "active", role: "admin", platformOwnership: null }),
  });

  assert.deepEqual(result, { ok: true, userId: "admin-user" });
});

test("knowledge writes reject a read-only key before loading the account", async () => {
  let accountLookups = 0;
  const result = await authorizeKnowledgeAdministrator(requestWithKey("read-key"), "write", {
    resolveApiKey: async () => ({ valid: true, userId: "admin-user", scope: "read_only" }),
    findUser: async () => {
      accountLookups++;
      return { accountStatus: "active", role: "admin", platformOwnership: null };
    },
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 403);
    assert.equal(result.code, "INSUFFICIENT_KEY_SCOPE");
  }
  assert.equal(accountLookups, 0);
});

test("knowledge administration rejects inactive and non-admin accounts", async () => {
  const inactive = await authorizeKnowledgeAdministrator(requestWithKey("full-key"), "read", {
    resolveApiKey: async () => ({ valid: true, userId: "suspended-user", scope: "full" }),
    findUser: async () => ({ accountStatus: "suspended", role: "admin", platformOwnership: null }),
  });
  const nonAdmin = await authorizeKnowledgeAdministrator(requestWithKey("full-key"), "read", {
    resolveApiKey: async () => ({ valid: true, userId: "member", scope: "full" }),
    findUser: async () => ({ accountStatus: "active", role: "user", platformOwnership: null }),
  });

  assert.equal(inactive.ok, false);
  if (!inactive.ok) assert.equal(inactive.status, 401);
  assert.equal(nonAdmin.ok, false);
  if (!nonAdmin.ok) assert.equal(nonAdmin.status, 403);
});

test("knowledge authorization fails closed when identity storage is unavailable", async () => {
  const result = await authorizeKnowledgeAdministrator(requestWithKey("full-key"), "read", {
    resolveApiKey: async () => ({ valid: true, userId: "admin-user", scope: "full" }),
    findUser: async () => { throw new Error("private database detail"); },
  });

  assert.deepEqual(result, {
    ok: false,
    status: 503,
    code: "AUTH_UNAVAILABLE",
    error: "Knowledge authorization is temporarily unavailable.",
  });
});
