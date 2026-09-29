import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cosineSimilarity,
  generateLocalDenseEmbedding,
  computeLexicalScore,
  computeHybridScore,
  getEmbeddingModel,
} from "./embeddings";

describe("Semantic Embeddings & Hybrid Similarity (BQ-10)", () => {
  it("resolves the current active embedding model identifier", () => {
    const model = getEmbeddingModel();
    assert.ok(["openai-3-small", "gemini-3.8-flash", "local-256"].includes(model));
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
