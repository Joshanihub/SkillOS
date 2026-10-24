import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cosineSimilarity,
  generateLocalDenseEmbedding,
  computeLexicalScore,
  computeHybridScore,
  getEmbeddingModel,
  compatibleEmbeddingSimilarity,
  generateEmbeddingWithModel,
} from "./embeddings";

describe("Semantic Embeddings & Hybrid Similarity (BQ-10)", () => {
  it("resolves the current active embedding model identifier", () => {
    const model = getEmbeddingModel();
    assert.ok([
      "openai-text-embedding-3-small",
      "google-gemini-embedding-001-256",
      "local-256",
    ].includes(model));
  });

  it("sends Gemini embedding credentials in the API key header, not the URL", async () => {
    const previousOpenAiKey = process.env.OPENAI_API_KEY;
    const previousGeminiKey = process.env.GEMINI_API_KEY;
    const previousFetch = globalThis.fetch;
    const requests: Array<{ url: URL; headers: Headers; body: Record<string, unknown> }> = [];
    delete process.env.OPENAI_API_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-embedding-key";
    globalThis.fetch = async (input, init) => {
      requests.push({
        url: input instanceof Request ? new URL(input.url) : new URL(String(input)),
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ embedding: { values: [0.25, 0.75] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    try {
      const queryEmbedding = await generateEmbeddingWithModel("sample query", "query");
      const documentEmbedding = await generateEmbeddingWithModel("sample document", "document");
      assert.ok(Math.abs(queryEmbedding.vector[0] - 0.25 / Math.sqrt(0.625)) < 1e-12);
      assert.ok(Math.abs(queryEmbedding.vector[1] - 0.75 / Math.sqrt(0.625)) < 1e-12);
      assert.equal(queryEmbedding.model, "google-gemini-embedding-001-256");
      assert.equal(documentEmbedding.model, "google-gemini-embedding-001-256");
      assert.equal(requests.length, 2);
      for (const request of requests) {
        assert.equal(request.url.pathname, "/v1beta/models/gemini-embedding-001:embedContent");
        assert.equal(request.url.search, "");
        assert.equal(request.headers.get("x-goog-api-key"), "test-gemini-embedding-key");
        assert.equal(request.headers.has("authorization"), false);
        assert.equal(request.body.model, "models/gemini-embedding-001");
      }
      assert.deepEqual(requests.map((request) => request.body.embedContentConfig), [
        { taskType: "RETRIEVAL_QUERY", outputDimensionality: 256 },
        { taskType: "RETRIEVAL_DOCUMENT", outputDimensionality: 256 },
      ]);
    } finally {
      globalThis.fetch = previousFetch;
      if (previousOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = previousOpenAiKey;
      if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousGeminiKey;
    }
  });

  it("reports local fallback identity when the configured Gemini provider fails", async () => {
    const previousOpenAiKey = process.env.OPENAI_API_KEY;
    const previousGeminiKey = process.env.GEMINI_API_KEY;
    const previousFetch = globalThis.fetch;
    delete process.env.OPENAI_API_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-embedding-key";
    globalThis.fetch = async () => new Response("unavailable", { status: 503 });

    try {
      const result = await generateEmbeddingWithModel("sample text", "document");
      assert.equal(result.model, "local-256");
      assert.equal(result.vector.length, 256);
    } finally {
      globalThis.fetch = previousFetch;
      if (previousOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = previousOpenAiKey;
      if (previousGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousGeminiKey;
    }
  });

  it("scores stored vectors only when their recorded model matches the query model", () => {
    const queryEmbedding = { model: "google-gemini-embedding-001-256", vector: [1, 0] };
    assert.equal(compatibleEmbeddingSimilarity(queryEmbedding, queryEmbedding.model, [1, 0]), 1);
    assert.equal(compatibleEmbeddingSimilarity(queryEmbedding, "legacy-gemini-vector", [1, 0]), 0);
    assert.equal(compatibleEmbeddingSimilarity(queryEmbedding, queryEmbedding.model, undefined), 0);
  });

  it("computes cosine similarity accurately", () => {
    const vecA = [1, 0, 0];
    const vecB = [1, 0, 0];
    const vecC = [0, 1, 0];

    assert.ok(Math.abs(cosineSimilarity(vecA, vecB) - 1.0) < 0.0001);
    assert.ok(Math.abs(cosineSimilarity(vecA, vecC) - 0.0) < 0.0001);
  });

  it("generates normalized 256-dim dense embeddings", () => {
    const emb = generateLocalDenseEmbedding("SkillOS Labs Inc Autonomous Agent Framework");
    assert.equal(emb.length, 256);

    let norm = 0;
    for (const v of emb) norm += v * v;
    const mag = Math.sqrt(norm);
    assert.ok(Math.abs(mag - 1.0) < 0.01, `Magnitude was ${mag}, expected ~1.0`);
  });

  it("yields higher similarity for semantically related phrases than unrelated", () => {
    const embTarget = generateLocalDenseEmbedding("autonomous artificial intelligence safety and alignment");
    const embRelated = generateLocalDenseEmbedding("ai safety evaluation and alignment benchmark frameworks");
    const embUnrelated = generateLocalDenseEmbedding("recipe for homemade sourdough bread with yeast");

    const simRelated = cosineSimilarity(embTarget, embRelated);
    const simUnrelated = cosineSimilarity(embTarget, embUnrelated);

    assert.ok(
      simRelated > simUnrelated,
      `Related similarity (${simRelated}) should be strictly greater than unrelated (${simUnrelated})`
    );
  });

  it("computes lexical score with exact match bonus", () => {
    const query = "financial due diligence";
    const exactDoc = "A comprehensive report on financial due diligence for M&A.";
    const partialDoc = "A report on financial metrics.";
    const noneDoc = "Overview of Kubernetes cluster networking.";

    const scoreExact = computeLexicalScore(query, exactDoc);
    const scorePartial = computeLexicalScore(query, partialDoc);
    const scoreNone = computeLexicalScore(query, noneDoc);

    assert.ok(scoreExact > scorePartial);
    assert.ok(scorePartial > scoreNone);
    assert.equal(scoreNone, 0);
  });

  it("combines scores via computeHybridScore with expected authority weighting", () => {
    // High semantic + high authority
    const scoreA = computeHybridScore(0.85, 0.80, 95);
    // Low semantic + low authority
    const scoreB = computeHybridScore(0.20, 0.20, 50);

    assert.ok(scoreA > scoreB);
    assert.ok(scoreA <= 1.0);
    assert.ok(scoreB >= 0.0);
  });
});
