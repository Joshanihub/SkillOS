/**
 * SkillOS Labs Inc Knowledge Persistence Helper (BQ-05)
 *
 * Upserts KnowledgeItem arrays into the KnowledgeDocument store.
 * Called by:
 *   - knowledge/document.ingested Inngest function (after scraping a URL)
 *   - POST /api/knowledge/ingest (user-pushed raw text)
 *   - Tavily source post-retrieval (auto-persist live web results)
 *
 * Deduplication strategy: upsert on `url` (unique index).
 * Documents without a URL are always inserted as new records.
 *
 * Failure mode: individual upsert failures are caught and logged;
 * a single bad document does not abort the rest of the batch.
 */
import { prisma } from "@/lib/prisma";
import { generateEmbeddingWithModel } from "./embeddings";
import type { KnowledgeItem } from "./types";

export interface PersistOptions {
  /** Override TTL for all documents in this batch. null = keep indefinitely. */
  expiresAt?: Date | null;
  /** Extra metadata to merge into each document's metadata JSON. */
  extraMetadata?: Record<string, unknown>;
}

export interface PersistFailure {
  itemTitle: string;
  url?: string;
  sourceId: string;
  error: string;
  occurredAt: string;
}

export interface DetailedPersistResult {
  persisted: number;
  failed: number;
  failures: PersistFailure[];
}

/**
 * Persists an array of KnowledgeItems to the KnowledgeDocument table with detailed telemetry.
 * Returns persisted count, failed count, and individual failure details.
 */
export async function persistKnowledgeItemsDetailed(
  items: KnowledgeItem[],
  options: PersistOptions = {}
): Promise<DetailedPersistResult> {
  let persisted = 0;
  const failures: PersistFailure[] = [];

  for (const item of items) {
    try {
      const metadata = JSON.stringify({
        ...((item.metadata as Record<string, unknown>) ?? {}),
        ...(options.extraMetadata ?? {}),
      });

      // Compute embedding at persist time (once per document) so retrieval
      // never needs to re-embed candidates. Failures are non-fatal — the
      // document is still stored, just without a pre-computed vector.
      let embeddingVector: string | undefined;
      let embeddingModel: string | undefined;
      try {
        const combinedText = `${item.title}\n${item.content}`;
        const result = await generateEmbeddingWithModel(combinedText, "document");
        embeddingVector = JSON.stringify(result.vector);
        embeddingModel = result.model;
      } catch (embErr) {
        console.error(
          `[KnowledgePersist] Embedding generation skipped for "${item.title}": ` +
          `${embErr instanceof Error ? embErr.message : String(embErr)}\n`
        );
      }

      if (item.url) {
        // Upsert: update existing record for this URL with fresher content
        await prisma.knowledgeDocument.upsert({
          where: { url: item.url },
          update: {
            title: item.title,
            content: item.content.slice(0, 10_000),
            authorityScore: item.authorityScore,
            publishedAt: item.publishedAt ? new Date(item.publishedAt) : undefined,
            retrievedAt: new Date(item.retrievedAt),
            expiresAt: options.expiresAt !== undefined ? options.expiresAt : undefined,
            metadata,
            ...(embeddingVector !== undefined && { embeddingVector, embeddingModel }),
          },
          create: {
            sourceId: item.sourceId,
            sourceType: item.sourceType,
            title: item.title,
            content: item.content.slice(0, 10_000),
            url: item.url,
            authorityScore: item.authorityScore,
            publishedAt: item.publishedAt ? new Date(item.publishedAt) : undefined,
            retrievedAt: new Date(item.retrievedAt),
            expiresAt: options.expiresAt ?? null,
            metadata,
            embeddingVector: embeddingVector ?? null,
            embeddingModel: embeddingModel ?? null,
          },
        });
      } else {
        // No URL — always insert as a new record (raw text uploads, internal docs)
        await prisma.knowledgeDocument.create({
          data: {
            sourceId: item.sourceId,
            sourceType: item.sourceType,
            title: item.title,
            content: item.content.slice(0, 10_000),
            url: null,
            authorityScore: item.authorityScore,
            publishedAt: item.publishedAt ? new Date(item.publishedAt) : undefined,
            retrievedAt: new Date(item.retrievedAt),
            expiresAt: options.expiresAt ?? null,
            metadata,
            embeddingVector: embeddingVector ?? null,
            embeddingModel: embeddingModel ?? null,
          },
        });
      }

      persisted++;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      failures.push({
        itemTitle: item.title,
        url: item.url,
        sourceId: item.sourceId,
        error: errorMessage,
        occurredAt: new Date().toISOString(),
      });

      // Emit dead-letter diagnostic log with full context
      console.error(
        `[KnowledgeDeadLetter] Ingestion persistence failed for "${item.title}" ` +
        `source=${item.sourceId} url=${item.url ?? "none"}: ${errorMessage}\n`
      );
    }
  }

  return {
    persisted,
    failed: failures.length,
    failures,
  };
}

/**
 * Backwards-compatible wrapper returning the count of persisted items.
 */
export async function persistKnowledgeItems(
  items: KnowledgeItem[],
  options: PersistOptions = {}
): Promise<number> {
  const result = await persistKnowledgeItemsDetailed(items, options);
  return result.persisted;
}
