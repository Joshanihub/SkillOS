/**
 * SkillOS Knowledge Persistence Helper (BQ-05)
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
import type { KnowledgeItem } from "./types";

export interface PersistOptions {
  /** Override TTL for all documents in this batch. null = keep indefinitely. */
  expiresAt?: Date | null;
  /** Extra metadata to merge into each document's metadata JSON. */
  extraMetadata?: Record<string, unknown>;
}

/**
 * Persists an array of KnowledgeItems to the KnowledgeDocument table.
 * Returns the count of successfully persisted documents.
 */
export async function persistKnowledgeItems(
  items: KnowledgeItem[],
  options: PersistOptions = {}
): Promise<number> {
  let persisted = 0;

  for (const item of items) {
    try {
      const metadata = JSON.stringify({
        ...((item.metadata as Record<string, unknown>) ?? {}),
        ...(options.extraMetadata ?? {}),
      });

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
          },
        });
      }

      persisted++;
    } catch (err) {
      // Log but continue — a single duplicate or constraint error must not abort the batch
      process.stderr.write(
        `[KnowledgePersist] Failed to persist item "${item.title}": ` +
        `${err instanceof Error ? err.message : String(err)}\n`
      );
    }
  }

  return persisted;
}
