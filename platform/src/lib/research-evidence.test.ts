import assert from "node:assert/strict";
import { test } from "node:test";
import { getBenchmarkEvidence } from "./benchmark-evidence";
import { retrieveResearchEvidence } from "./research-evidence";

test("the legacy benchmark entrypoint delegates to live research instead of stored citations", () => {
  assert.equal(getBenchmarkEvidence, retrieveResearchEvidence);
});

test("research evidence comes from the provider with the question and industry", async () => {
  const previousKey = process.env.TAVILY_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.TAVILY_API_KEY = "test-provider-key";
  let observedQuery = "";
  globalThis.fetch = async (_input, init) => {
    const authorization = new Headers(init?.headers).get("authorization");
    assert.equal(authorization, "Bearer test-provider-key");
    const requestBody = JSON.parse(String(init?.body)) as { query?: string };
    observedQuery = requestBody.query ?? "";
    return Response.json({
      results: [{
        title: "Retrieved source",
        url: "https://example.com/source",
        content: "Provider supplied excerpt.",
        score: 0.87,
        published_date: "2026-10-22T00:00:00Z",
      }],
    });
  };

  try {
    const evidence = await retrieveResearchEvidence("  current policy  ", "  Healthcare  ");
    assert.equal(observedQuery, "current policy — Healthcare");
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].title, "Retrieved source");
    assert.equal(evidence[0].snippet, "Provider supplied excerpt.");
    assert.equal(evidence[0].url, "https://example.com/source");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = previousKey;
  }
});

test("research evidence fails closed without a provider key", async () => {
  const previousKey = process.env.TAVILY_API_KEY;
  delete process.env.TAVILY_API_KEY;
  try {
    await assert.rejects(
      () => retrieveResearchEvidence("A sufficiently long research question"),
      /TAVILY_API_KEY is not configured/,
    );
  } finally {
    if (previousKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = previousKey;
  }
});

test("an empty provider result remains empty and does not receive authored fallback evidence", async () => {
  const previousKey = process.env.TAVILY_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.TAVILY_API_KEY = "test-provider-key";
  globalThis.fetch = async () => Response.json({ results: [] });

  try {
    assert.deepEqual(await retrieveResearchEvidence("A sufficiently long research question"), []);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = previousKey;
  }
});
