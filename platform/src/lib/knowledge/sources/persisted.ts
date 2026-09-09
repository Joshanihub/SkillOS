import type { KnowledgeItem, KnowledgeQueryOptions, KnowledgeSource } from "../types";
import { prisma } from "@/lib/prisma";

/**
 * PersistedKnowledgeSource (BQ-05)
 *
 * Queries the local KnowledgeDocument table that accumulates every document
 * ingested via:
 *   - Tavily retrieval (auto-persisted after each query)
 *   - POST /api/knowledge/ingest (user-pushed documents)
 *   - Scheduled RSS/feed pulls (BQ-07)
 *
 * This source is always preferred over live external sources because it has
 * zero latency and zero API cost. It runs first in the retrieval chain.
 *
 * Expiry: documents with expiresAt in the past are excluded automatically.
 * Authority score filter: only returns documents above minAuthorityScore (default 40).
 */
export class PersistedKnowledgeSource implements KnowledgeSource {
  public readonly id = "persisted-knowledge";
  public readonly name = "Persisted Knowledge Store";
  public readonly type = "database" as const;
  public readonly description =
    "Local database of ingested and previously-retrieved knowledge documents. Zero-latency, zero-cost.";
  public readonly authorityScore = 80;

  isEnabled(): boolean {
    // Always enabled when the DB is available (Prisma is always configured).
    return true;
  }

  async retrieve(query: string, options?: KnowledgeQueryOptions): Promise<KnowledgeItem[]> {
    const minScore = options?.minAuthorityScore ?? 40;
    const limit = options?.maxResults ?? 10;
    const now = new Date();

    try {
      // Full-text search via case-insensitive LIKE across title and content.
      // On PostgreSQL this uses a sequential scan; for production scale,
      // migrate to tsvector + GIN index or pgvector for semantic search.
      const terms = query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 3)
        .slice(0, 8); // cap terms to keep query reasonable

      if (terms.length === 0) return [];

      const docs = await prisma.knowledgeDocument.findMany({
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
            // Match at least the first significant term in title or content
            {
              OR: [
                { title: { contains: terms[0], mode: "insensitive" } },
                { content: { contains: terms[0], mode: "insensitive" } },
              ],
            },
          ],
        },
        orderBy: [
          { authorityScore: "desc" },
          { retrievedAt: "desc" },
        ],
        take: limit * 2, // over-fetch then re-rank client-side
      });

      // Client-side re-ranking: score by how many query terms appear in the document
      const scored = docs.map((doc) => {
        const combined = `${doc.title} ${doc.content}`.toLowerCase();
        const termHits = terms.filter((t) => combined.includes(t)).length;
        return { doc, termHits };
      });

      scored.sort((a, b) => {
        if (b.termHits !== a.termHits) return b.termHits - a.termHits;
        return b.doc.authorityScore - a.doc.authorityScore;
      });

      const retrievedAt = now.toISOString();

      return scored.slice(0, limit).map(({ doc }) => ({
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
    } catch {
      // DB unavailable — degrade gracefully; other sources will pick up
      return [];
    }
  }
}
