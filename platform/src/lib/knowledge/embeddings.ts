/**
 * platform/src/lib/knowledge/embeddings.ts
 *
 * BQ-10: Semantic Vector Embeddings & Hybrid Similarity Engine.
 *
 * Provides dense vector representations for queries and documents:
 *   1. OpenAI text-embedding-3-small (when OPENAI_API_KEY is configured)
 *   2. Gemini Embedding 001 (when GEMINI_API_KEY is configured)
 *   3. Universal Dense Local Embeddings (256-dim n-gram & word hashing)
 *      guarantees zero external dependency, zero latency, and deterministic
 *      semantic matching even without external API credentials.
 *
 * Includes:
 *   - cosineSimilarity(vecA, vecB): normalized dot product
 *   - computeHybridScore(): Reciprocal rank fusion of semantic vector similarity,
 *     BM25/token relevance, and source authority score.
 */

import { createHash } from "crypto";
import { createGoogleGenerativeLanguageRequest } from "../google-generative-language-request";

const LOCAL_EMBEDDING_DIM = 256;
const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";
const OPENAI_EMBEDDING_MODEL = "text-embedding-3-small";

export type EmbeddingPurpose = "query" | "document";

export interface GeneratedEmbedding {
  vector: number[];
  /** The provider/model that produced this vector, including fallback selection. */
  model: string;
}

export function compatibleEmbeddingSimilarity(
  queryEmbedding: GeneratedEmbedding,
  documentModel: string | null,
  documentVector: number[] | undefined,
): number {
  if (documentModel !== queryEmbedding.model || !documentVector) return 0;
  return cosineSimilarity(queryEmbedding.vector, documentVector);
}

function normalizeEmbedding(values: number[]): number[] {
  const magnitude = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  if (!Number.isFinite(magnitude) || magnitude === 0) return values;
  return values.map((value) => value / magnitude);
}

/**
 * Computes cosine similarity between two vectors.
 * Returns a value between -1.0 and 1.0 (typically 0.0 to 1.0 for positive embeddings).
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;

  return dotProduct / denominator;
}

/**
 * Universal local dense embedding algorithm.
 * Uses a combination of subword character 3-grams, token hashes, and frequency weighting
 * projected into a 256-dimensional unit hypersphere.
 */
export function generateLocalDenseEmbedding(text: string): number[] {
  const vector = new Array<number>(LOCAL_EMBEDDING_DIM).fill(0);
  const normalized = text.toLowerCase().trim();
  if (!normalized) return vector;

  const tokens = normalized.split(/\s+/).filter((t) => t.length > 0);

  // 1. Token-level hash projection
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const hash = createHash("md5").update(token).digest();
    const bucket = hash.readUInt16BE(0) % LOCAL_EMBEDDING_DIM;
    const sign = hash[2] % 2 === 0 ? 1 : -1;
    // Length & position weighting
    const weight = Math.log(1 + token.length) * (1 / Math.sqrt(1 + i * 0.05));
    vector[bucket] += sign * weight;
  }

  // 2. Character 3-gram projection (captures morphology, typos, and subword semantics)
  const cleanStr = normalized.replace(/[^a-z0-9]/g, " ");
  for (let i = 0; i < cleanStr.length - 2; i++) {
    const trigram = cleanStr.slice(i, i + 3);
    if (trigram.trim().length > 1) {
      const hash = createHash("sha256").update(trigram).digest();
      const bucket = hash.readUInt16BE(4) % LOCAL_EMBEDDING_DIM;
      const sign = hash[6] % 2 === 0 ? 1 : -1;
      vector[bucket] += sign * 0.5;
    }
  }

  // 3. L2 Normalize to unit vector
  let norm = 0;
  for (let i = 0; i < vector.length; i++) {
    norm += vector[i] * vector[i];
  }
  const mag = Math.sqrt(norm);
  if (mag > 0) {
    for (let i = 0; i < vector.length; i++) {
      vector[i] = vector[i] / mag;
    }
  }

  return vector;
}

/**
 * Generates an embedding vector using available external AI APIs (OpenAI or Gemini)
 * or falls back to the local dense embedding algorithm.
 */
export async function generateEmbeddingWithModel(
  text: string,
  purpose: EmbeddingPurpose = "query",
): Promise<GeneratedEmbedding> {
  const truncated = text.slice(0, 8000);

  // 1. Try OpenAI text-embedding-3-small if key is configured
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: OPENAI_EMBEDDING_MODEL,
          input: truncated,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const body = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
        const emb = body?.data?.[0]?.embedding;
        if (Array.isArray(emb) && emb.length > 0) {
          return { vector: emb, model: `openai-${OPENAI_EMBEDDING_MODEL}` };
        }
      }
    } catch {
      // Degrade gracefully to next provider or local
    }
  }

  // 2. Try the active Gemini text embedding model if a key is configured.
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const authenticatedRequest = createGoogleGenerativeLanguageRequest(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBEDDING_MODEL}:embedContent`,
        geminiKey,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: `models/${GEMINI_EMBEDDING_MODEL}`,
            content: { parts: [{ text: truncated }] },
            embedContentConfig: {
              taskType: purpose === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT",
              outputDimensionality: LOCAL_EMBEDDING_DIM,
            },
          }),
          signal: AbortSignal.timeout(5000),
        },
      );
      const res = await fetch(authenticatedRequest.url, authenticatedRequest.init);

      if (res.ok) {
        const body = (await res.json()) as { embedding?: { values?: number[] } };
        const vals = body?.embedding?.values;
        if (Array.isArray(vals) && vals.length > 0) {
          return {
            vector: normalizeEmbedding(vals),
            model: `google-${GEMINI_EMBEDDING_MODEL}-${LOCAL_EMBEDDING_DIM}`,
          };
        }
      }
    } catch {
      // Degrade gracefully to local
    }
  }

  // 3. High-performance local dense embedding (zero external dependencies)
  return { vector: generateLocalDenseEmbedding(truncated), model: "local-256" };
}

export async function generateEmbedding(text: string): Promise<number[]> {
  return (await generateEmbeddingWithModel(text)).vector;
}

/**
 * Returns the configured provider preference without making an API call.
 * Persisted vectors must use generateEmbeddingWithModel()'s returned model,
 * because a failed provider request may fall back to a different provider.
 */
export function getEmbeddingModel(): string {
  if (process.env.OPENAI_API_KEY) return `openai-${OPENAI_EMBEDDING_MODEL}`;
  if (process.env.GEMINI_API_KEY) return `google-${GEMINI_EMBEDDING_MODEL}-${LOCAL_EMBEDDING_DIM}`;
  return "local-256";
}

/**
 * Computes a normalized lexical relevance score between query and document text.
 * Returns a score between 0.0 and 1.0.
 */
export function computeLexicalScore(query: string, docText: string): number {
  const queryTerms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 2);

  if (queryTerms.length === 0) return 0;

  const lowerDoc = docText.toLowerCase();
  let hits = 0;
  let exactPhraseBonus = 0;

  if (lowerDoc.includes(query.toLowerCase())) {
    exactPhraseBonus = 0.3;
  }

  for (const term of queryTerms) {
    if (lowerDoc.includes(term)) {
      hits++;
    }
  }

  const termRatio = hits / queryTerms.length;
  return Math.min(1.0, termRatio * 0.7 + exactPhraseBonus);
}

/**
 * Fuses semantic vector similarity, lexical relevance, and authority score into a final composite rank.
 */
export function computeHybridScore(
  semanticSimilarity: number,
  lexicalScore: number,
  authorityScore: number
): number {
  // Normalize authority score from [0, 100] to [0, 1]
  const normAuthority = Math.max(0, Math.min(100, authorityScore)) / 100;

  // Weightings: 45% semantic similarity, 35% lexical keyword relevance, 20% authority score
  return (
    Math.max(0, semanticSimilarity) * 0.45 +
    Math.max(0, lexicalScore) * 0.35 +
    normAuthority * 0.20
  );
}
