import type { KnowledgeItem, KnowledgeQueryOptions, KnowledgeSource } from "../types";
import { prisma } from "@/lib/prisma";
import type { KnowledgeDocument } from "@prisma/client";
import {
  generateEmbeddingWithModel,
  compatibleEmbeddingSimilarity,
  computeLexicalScore,
  computeHybridScore,
} from "../embeddings";


/**
 * PersistedKnowledgeSource (BQ-05, BQ-10)
 *
 * Queries the local KnowledgeDocument table that accumulates every document
 * ingested via:
 *   - Tavily retrieval (auto-persisted after each query)
 *   - POST /api/knowledge/ingest (user-pushed documents)
 *   - Scheduled RSS/feed pulls (BQ-08)
 *
 * Employs Hybrid Semantic & Lexical Retrieval (BQ-10):
 *   1. Broad Candidate Recall: OR-based matching across query terms for non-expired docs.
 *   2. Semantic Vector Similarity: Compares query embedding against document representation.
 *   3. Lexical BM25/Frequency Scoring: Rewards exact keyword and phrase matches.
 *   4. Authority Fusion: Ranks by composite score combining semantic, lexical, and authority factors.
 */
export class PersistedKnowledgeSource implements KnowledgeSource {
  public readonly id = "persisted-knowledge";
  public readonly name = "Persisted Knowledge Store";
  public readonly type = "database" as const;
  public readonly description =
    "Local database of ingested and previously-retrieved knowledge documents with hybrid semantic vector retrieval.";
  public readonly authorityScore = 80;

  isEnabled(): boolean {
    return true;
  }

  async retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]> {
    const minScore = options?.minAuthorityScore ?? 40;
    const limit = options?.maxResults ?? 10;
    const now = new Date();

    try {
      const terms = query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 2)
        .slice(0, 10);

      if (terms.length === 0) return [];

      // Broad candidate retrieval: match any key term in title or content
      const termOrClauses = terms.map((t) => ({
        OR: [
          { title: { contains: t, mode: "insensitive" as const } },
          { content: { contains: t, mode: "insensitive" as const } },
        ],
      }));

      const candidateDocs = await prisma.knowledgeDocument.findMany({
        where: {
          AND: [
            { authorityScore: { gte: minScore } },
            // Exclude expired documents
            {
              OR: [
                { expiresAt: null },
                { expiresAt: { gt: now } },
              ],
            },
            { OR: termOrClauses },
          ],
        },
        orderBy: [
          { authorityScore: "desc" },
          { retrievedAt: "desc" },
        ],
        take: Math.min(100, limit * 4), // candidate pool for hybrid re-ranking
      });

      if (candidateDocs.length === 0) return [];

      // Compute query embedding once for the whole candidate set.
      const queryEmbedding = await generateEmbeddingWithModel(query, "query");

      // Score each candidate with hybrid fusion (semantic + lexical + authority).
      // Only compare pre-computed vectors from the same embedding space. Stale
      // or missing vectors retain lexical/authority ranking without triggering
      // one provider request per candidate on every search.
      const scored = candidateDocs.map((doc: KnowledgeDocument) => {
        const combinedText = `${doc.title}\n${doc.content}`;

        let docVector: number[] | undefined;
        if (doc.embeddingVector && doc.embeddingModel === queryEmbedding.model) {
          try {
            const parsed = JSON.parse(doc.embeddingVector) as unknown;
            if (Array.isArray(parsed) && parsed.every((value) => typeof value === "number" && Number.isFinite(value))) {
              docVector = parsed;
            }
          } catch {
            // Keep lexical and authority ranking available for corrupt vectors.
          }
        }

        const sim = compatibleEmbeddingSimilarity(queryEmbedding, doc.embeddingModel, docVector);
        const lex = computeLexicalScore(query, combinedText);
        const hybridScore = computeHybridScore(sim, lex, doc.authorityScore);

        return { doc, hybridScore };
      });

      // Sort by hybrid composite rank
      scored.sort(
        (a: { doc: KnowledgeDocument; hybridScore: number }, b: { doc: KnowledgeDocument; hybridScore: number }) =>
          b.hybridScore - a.hybridScore
      );

      const retrievedAt = now.toISOString();

      return scored.slice(0, limit).map(({ doc }: { doc: KnowledgeDocument }) => ({
        id: doc.id,
        sourceId: this.id,
        sourceType: this.type,
        title: doc.title,
        content: doc.content,
        url: doc.url ?? undefined,
        authorityScore: doc.authorityScore,
        publishedAt: doc.publishedAt?.toISOString(),
        retrievedAt,
        metadata: (() => {
          try {
            return JSON.parse(doc.metadata) as Record<string, unknown>;
          } catch {
            return {};
          }
        })(),
      }));
    } catch (err) {
      // Degrade gracefully; other sources will pick up
      console.error("[persisted-knowledge] Hybrid retrieval query error:", err);
      return [];
    }
  }
}

