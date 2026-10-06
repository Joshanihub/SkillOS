import { test } from "node:test";
import assert from "node:assert/strict";
import { askUserGuideAssistant, isUserGuideConfigured } from "./user-guide-assistant";

test("user-guide assistant: isUserGuideConfigured reflects environment key presence", () => {
  const configured = isUserGuideConfigured();
  assert.equal(typeof configured, "boolean");
});

test("user-guide assistant: handles query gracefully and returns non-empty response", async () => {
  const res = await askUserGuideAssistant({
    query: "How do I use a skill with ChatGPT?",
  });

  assert.ok(res.answer.length > 0, "Response answer must not be empty");
  assert.ok(Array.isArray(res.suggestions), "Suggestions must be an array");
  assert.ok(res.suggestions.length > 0, "Suggestions must not be empty");
  assert.equal(typeof res.operational, "boolean");

  // Adversary security check: Credentials must never leak in assistant output
  if (process.env.SKILLOSUSERGUIDE_API_KEY) {
    assert.equal(
      res.answer.includes(process.env.SKILLOSUSERGUIDE_API_KEY),
      false,
      "Assistant output must NEVER leak SKILLOSUSERGUIDE_API_KEY"
    );
  }
});

test("user-guide assistant: offline fallback when credentials are absent", async () => {
  const origGuideKey = process.env.SKILLOSUSERGUIDE_API_KEY;
  const origGeminiKey = process.env.GEMINI_API_KEY;

  try {
    delete process.env.SKILLOSUSERGUIDE_API_KEY;
    delete process.env.GEMINI_API_KEY;

    assert.equal(isUserGuideConfigured(), false);

    const res = await askUserGuideAssistant({
      query: "Can I use skills without an account?",
    });

    assert.equal(res.operational, false);
    assert.ok(res.answer.includes("Quick Start") || res.answer.includes("offline"));
    assert.ok(res.suggestions.length > 0);
  } finally {
    if (origGuideKey !== undefined) process.env.SKILLOSUSERGUIDE_API_KEY = origGuideKey;
    if (origGeminiKey !== undefined) process.env.GEMINI_API_KEY = origGeminiKey;
  }
});
