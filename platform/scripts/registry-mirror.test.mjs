import assert from "node:assert/strict";
import test from "node:test";
import { registryContentsMatch } from "./registry-mirror.mjs";

test("registry mirror comparison treats CRLF and LF as equivalent", () => {
  assert.equal(
    registryContentsMatch(Buffer.from("line one\r\nline two\r\n"), Buffer.from("line one\nline two\n")),
    true,
  );
});

test("registry mirror comparison still detects content changes", () => {
  assert.equal(
    registryContentsMatch(Buffer.from("canonical skill content\n"), Buffer.from("different runtime content\n")),
    false,
  );
});
