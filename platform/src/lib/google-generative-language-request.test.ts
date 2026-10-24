import assert from "node:assert/strict";
import test from "node:test";
import { createGoogleGenerativeLanguageRequest } from "./google-generative-language-request";

test("Gemini API credentials are placed in the required header and preserve safe query options", () => {
  const request = createGoogleGenerativeLanguageRequest(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse",
    "test-gemini-key",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );

  assert.equal(request.url.search, "?alt=sse");
  assert.equal(request.url.searchParams.has("key"), false);
  assert.equal(new Headers(request.init.headers).get("x-goog-api-key"), "test-gemini-key");
  assert.equal(new Headers(request.init.headers).get("content-type"), "application/json");
});

test("Gemini request construction rejects credential-bearing or non-Google URLs", () => {
  assert.throws(
    () => createGoogleGenerativeLanguageRequest(
      "https://generativelanguage.googleapis.com/v1beta/models?key=leaked-key",
      "test-gemini-key",
    ),
    /must be sent in the x-goog-api-key header/i,
  );
  assert.throws(
    () => createGoogleGenerativeLanguageRequest("https://example.com/v1beta/models", "test-gemini-key"),
    /must target the Google Generative Language API/i,
  );
  assert.throws(
    () => createGoogleGenerativeLanguageRequest("https://generativelanguage.googleapis.com/v1beta/models", " "),
    /API key is required/i,
  );
});
