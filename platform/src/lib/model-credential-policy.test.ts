import assert from "node:assert/strict";
import test from "node:test";
import { mayReplaceModelCredential } from "./model-credential-policy";

test("a provider key can be saved when no active credential exists", () => {
  assert.equal(mayReplaceModelCredential({ state: "missing" }), true);
});

test("a revoked credential can be replaced", () => {
  assert.equal(mayReplaceModelCredential({ state: "revoked" }), true);
});

test("a readable active credential can be deliberately replaced", () => {
  assert.equal(mayReplaceModelCredential({ state: "active", readable: true }), true);
});

test("an unreadable active credential cannot be overwritten", () => {
  assert.equal(mayReplaceModelCredential({ state: "active", readable: false }), false);
});
