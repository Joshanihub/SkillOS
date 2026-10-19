import assert from "node:assert/strict";
import test from "node:test";
import { isAccountActive } from "./account-status";

test("only active accounts pass the status gate", () => {
  assert.equal(isAccountActive("active"), true);
  assert.equal(isAccountActive("suspended"), false);
  assert.equal(isAccountActive(undefined), false);
  assert.equal(isAccountActive("unknown"), false);
});
