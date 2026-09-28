/**
 * platform/src/lib/inngest/functions/knowledge-ingest.ts
 *
 * BQ-06: Inngest background function that processes knowledge ingestion jobs.
 *
 * Triggered by: knowledge/document.ingested
 * Dispatched by: POST /api/knowledge/ingest
 *
 * Steps:
 *   1. Scrape URL (if provided) via Tavily extract, or accept raw text directly
 *   2. Score the content (authority heuristic based on domain + source type)
 *   3. Persist non-founder sources to KnowledgeDocument via persistKnowledgeItems
 *   4. Return a summary for Inngest dashboard visibility
 *
 * Failure model:
 *   - Scraping failures surface as step errors (Inngest retries up to 3×)
 *   - Persistence failures are caught inside persistKnowledgeItems (non-fatal per item)
 *   - Missing TAVILY_API_KEY: URL extraction fails rather than fabricating content
 */

import { inngest } from "../client";
import { persistKnowledgeItems } from "@/lib/knowledge/persist";
import type { KnowledgeItem } from "@/lib/knowledge/types";
import { prisma } from "@/lib/prisma";

export interface KnowledgeIngestEventData {
  /** URL to scrape and ingest. Mutually exclusive with text. */
  url?: string;
  /** Raw text to ingest directly (no scraping). Mutually exclusive with url. */
  text?: string;
  /** Human-readable title. Required when text is provided; optional for URL (scraped). */
  title?: string;
  /** Source identifier stored on the document, e.g. "user-upload", "rss-feed". */
  sourceId: string;
  /** Authority score override 0–100. Defaults to 70 for user uploads. */
  authorityScore?: number;
  /** ISO datetime string. If set, document expires and is excluded from future queries. */
  expiresAt?: string | null;
  /** Extra metadata to attach. */
  metadata?: Record<string, unknown>;
}

/**
 * Derives an authority score from the URL domain.
 * Higher scores for known authoritative sources (.gov, .edu, major news).
 * This is a heuristic — users can override via authorityScore in the request.
 */
function deriveAuthorityScore(url: string, userOverride?: number): number {
  if (userOverride !== undefined) return Math.max(0, Math.min(100, userOverride));

  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname.endsWith(".gov") || hostname.endsWith(".gov.ke")) return 92;
    if (hostname.endsWith(".edu") || hostname.endsWith(".ac.ke")) return 88;
    if (/\b(reuters|bbc|ap\.org|apnews|ft\.com|wsj\.com|nature\.com|sciencedirect)\b/.test(hostname)) return 85;
    if (hostname.endsWith(".org")) return 75;
    if (hostname.endsWith(".com")) return 65;
    return 60;
  } catch {
    return 60;
  }
}

export const knowledgeIngest = inngest.createFunction(
  {
    id: "knowledge-ingest",
    name: "Ingest Knowledge Document",
    retries: 3,
    concurrency: { limit: 10 },
    triggers: [{ event: "knowledge/document.ingested" }],
  },
  async ({ event, step }) => {
    const data = event.data as KnowledgeIngestEventData;
    const founderKnowledgeItemId = typeof data.metadata?.founderKnowledgeItemId === "string"
      ? data.metadata.founderKnowledgeItemId
      : null;

    if (founderKnowledgeItemId) {
      await step.run("mark-founder-item-processing", async () => {
        await prisma.founderKnowledgeItem.update({
          where: { id: founderKnowledgeItemId },
          data: { ingestionStatus: "processing", ingestionError: null },
        });
      });
    }

    // Step 1: Acquire content — scrape URL or use provided text
    let content: { title: string; body: string; url?: string };
    try {
      content = await step.run("acquire-content", async () => {
        if (data.text) {
          return {
            title: data.title ?? "User-submitted document",
            body: data.text,
            url: undefined as string | undefined,
          };
        }

        if (!data.url) {
          throw new Error("Either url or text must be provided to knowledge/document.ingested.");
        }

        // SSRF guard check before attempting server-side extraction
        const { validateUrlSafety } = await import("@/lib/security/ssrf-guard");
        const safety = validateUrlSafety(data.url);
        if (!safety.safe) {
          throw new Error(`SSRF policy violation: ${safety.reason ?? "Prohibited URL"}`);
        }

        const tavilyKey = process.env.TAVILY_API_KEY;
        if (!tavilyKey) {
          throw new Error("TAVILY_API_KEY is required for URL knowledge extraction.");
        }

        // Resilient Tavily extract with exponential backoff on transient upstream errors
        let lastError: Error | null = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const response = await fetch("https://api.tavily.com/extract", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${tavilyKey}` },
              body: JSON.stringify({ urls: [data.url] }),
              signal: AbortSignal.timeout(20_000),
            });

            if (!response.ok) {
              const status = response.status;
              // Retry on rate limits (429) or transient gateway errors (502, 503, 504)
              if ((status === 429 || status >= 502) && attempt < 3) {
                const delayMs = attempt * 1500;
                await new Promise((res) => setTimeout(res, delayMs));
                continue;
              }
              throw new Error(`Knowledge extraction failed with HTTP ${status}.`);
            }

            const body = await response.json() as {
              results?: Array<{ url?: string; raw_content?: string; title?: string }>;
            };
            const result = body.results?.[0];
            const extractedContent = (result?.raw_content ?? "").slice(0, 10_000);
            if (!extractedContent) throw new Error("Knowledge extraction returned no readable content.");

            return {
              title: data.title ?? result?.title ?? data.url,
              body: extractedContent,
              url: data.url,
            };
          } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
            if (attempt < 3 && !lastError.message.includes("SSRF")) {
              await new Promise((res) => setTimeout(res, attempt * 1000));
            } else {
              break;
            }
          }
        }

        throw lastError ?? new Error("Knowledge extraction failed after retry attempts.");
      });
    } catch (error) {
      if (founderKnowledgeItemId) {
        await prisma.founderKnowledgeItem.update({
          where: { id: founderKnowledgeItemId },
          data: { ingestionStatus: "failed", ingestionError: error instanceof Error ? error.message : "Extraction failed." },
        }).catch(() => null);
      }
      throw error;
    }

    // Founder material remains owner-bound even when its requested visibility is
    // broader. A later review workflow must explicitly promote it.
    if (founderKnowledgeItemId) {
      await step.run("complete-founder-item", async () => {
        await prisma.founderKnowledgeItem.update({
          where: { id: founderKnowledgeItemId },
          data: { extractedContent: content.body, ingestionStatus: "ready", ingestionError: null },
        });
      });
      return {
        status: "ready_private_review_required",
        documentsStored: 0,
        title: content.title,
        url: content.url,
      };
    }

    // Step 2: Build KnowledgeItem and persist non-founder material.
    const persisted = await step.run("persist-document", async () => {
      const authorityScore = content.url
        ? deriveAuthorityScore(content.url, data.authorityScore)
        : (data.authorityScore ?? 70);

      const item: KnowledgeItem = {
        id: crypto.randomUUID(),
        sourceId: data.sourceId,
        sourceType: "api",
        title: content.title,
        content: content.body,
        url: content.url,
        authorityScore,
        retrievedAt: new Date().toISOString(),
        metadata: data.metadata,
      };

      const { persistKnowledgeItemsDetailed } = await import("@/lib/knowledge/persist");
      const result = await persistKnowledgeItemsDetailed([item], {
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        extraMetadata: { ingestedVia: "api", sourceId: data.sourceId },
      });

      if (result.persisted === 0 && result.failures.length > 0) {
        throw new Error(`Persistence failed for "${item.title}": ${result.failures[0]?.error ?? "Unknown error"}`);
      }

      return { count: result.persisted, title: item.title, url: item.url, authorityScore };
    });

    return {
      status: "ingested",
      documentsStored: persisted.count,
      title: persisted.title,
      url: persisted.url,
      authorityScore: persisted.authorityScore,
    };
  }
);
