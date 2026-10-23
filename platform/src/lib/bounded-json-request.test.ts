import assert from "node:assert/strict";
import { test } from "node:test";
import { readBoundedJsonRequest } from "./bounded-json-request";

const MAX_TEST_REQUEST_BYTES = 16;

test("bounded JSON reader accepts valid JSON at the byte limit", async () => {
  const requestBody = JSON.stringify({ a: "12345678" });
  assert.equal(new TextEncoder().encode(requestBody).byteLength, MAX_TEST_REQUEST_BYTES);
  const request = new Request("https://example.test/api", { method: "POST", body: requestBody });

  assert.deepEqual(await readBoundedJsonRequest(request, { maxBytes: MAX_TEST_REQUEST_BYTES }), {
    status: "ok",
    body: { a: "12345678" },
  });
});

test("bounded JSON reader rejects declared and streamed bodies over the limit", async () => {
  const declaredOversized = new Request("https://example.test/api", {
    method: "POST",
    headers: { "content-length": String(MAX_TEST_REQUEST_BYTES + 1) },
    body: "{}",
  });
  assert.deepEqual(await readBoundedJsonRequest(declaredOversized, { maxBytes: MAX_TEST_REQUEST_BYTES }), { status: "too_large" });

  const streamedOversized = new Request("https://example.test/api", {
    method: "POST",
    body: JSON.stringify({ a: "1234567890" }),
  });
  assert.deepEqual(await readBoundedJsonRequest(streamedOversized, { maxBytes: MAX_TEST_REQUEST_BYTES }), { status: "too_large" });
});

test("bounded JSON reader rejects malformed JSON and malformed UTF-8", async () => {
  const malformedJson = new Request("https://example.test/api", { method: "POST", body: "{" });
  assert.deepEqual(await readBoundedJsonRequest(malformedJson, { maxBytes: MAX_TEST_REQUEST_BYTES }), { status: "invalid_json" });

  const malformedUtf8 = new Request("https://example.test/api", {
    method: "POST",
    body: new Uint8Array([0x7b, 0xff, 0x7d]),
  });
  assert.deepEqual(await readBoundedJsonRequest(malformedUtf8, { maxBytes: MAX_TEST_REQUEST_BYTES }), { status: "invalid_json" });
});

test("bounded JSON reader handles an explicitly optional empty request body", async () => {
  const emptyRequest = new Request("https://example.test/api", { method: "POST" });
  assert.deepEqual(await readBoundedJsonRequest(emptyRequest, {
    maxBytes: MAX_TEST_REQUEST_BYTES,
    allowEmptyBody: true,
    emptyBodyValue: {},
  }), { status: "ok", body: {} });
});
