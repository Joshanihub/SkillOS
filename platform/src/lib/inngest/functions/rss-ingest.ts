/**
 * platform/src/lib/inngest/functions/rss-ingest.ts
 *
 * BQ-08: Scheduled RSS/Atom Feed Ingestion Engine.
 *
 * Runs automatically on an hourly cron schedule or on-demand via event:
 *   - Cron: "0 * * * *"
 *   - Event: "knowledge/rss.poll"
 *
 * Steps:
 *   1. Resolve feeds (from event payload or curated defaults).
 *   2. Fetch each feed with bounded timeout (15s) and realistic User-Agent.
 *   3. Parse RSS 2.0 or Atom 1.0 entries into normalized feed items.
 *   4. Persist newly discovered items into KnowledgeDocument with authority scoring and dedup.
 */

import { inngest } from "../client";
import { persistKnowledgeItems } from "@/lib/knowledge/persist";
import { validateUrlSafety } from "@/lib/security/ssrf-guard";
import type { KnowledgeItem } from "@/lib/knowledge/types";

export interface RssFeedConfig {
  name: string;
  url: string;
  authorityScore?: number;
  category?: string;
  ttlDays?: number;
}

export const DEFAULT_RSS_FEEDS: RssFeedConfig[] = [
  {
    name: "arXiv AI Research",
    url: "https://rss.arxiv.org/rss/cs.AI",
    authorityScore: 92,
    category: "research",
    ttlDays: 180,
  },
  {
    name: "MIT Technology Review AI",
    url: "https://www.technologyreview.com/feed/",
    authorityScore: 85,
    category: "industry",
    ttlDays: 90,
  },
  {
    name: "Hacker News Top",
    url: "https://news.ycombinator.com/rss",
    authorityScore: 72,
    category: "tech-news",
    ttlDays: 30,
  },
];

interface ParsedFeedItem {
  title: string;
  url: string;
  summary: string;
  publishedAt?: string;
}

/**
 * Strips HTML tags and unescapes basic HTML entities to yield clean plaintext.
 */
function cleanHtml(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[(.*?)\]\]>/gis, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses RSS 2.0 or Atom 1.0 XML feeds into normalized items without heavy external dependencies.
 */
export function parseRssOrAtomXml(xml: string): ParsedFeedItem[] {
  const items: ParsedFeedItem[] = [];

  // 1. Try RSS 2.0 <item> tags
  const rssItemMatches = xml.match(/<item[\s\S]*?<\/item>/gi);
  if (rssItemMatches && rssItemMatches.length > 0) {
    for (const itemXml of rssItemMatches) {
      const titleMatch = itemXml.match(/<title[\s\S]*?>([\s\S]*?)<\/title>/i);
      const linkMatch = itemXml.match(/<link[\s\S]*?>([\s\S]*?)<\/link>/i);
      const descMatch =
        itemXml.match(/<content:encoded[\s\S]*?>([\s\S]*?)<\/content:encoded>/i) ||
        itemXml.match(/<description[\s\S]*?>([\s\S]*?)<\/description>/i);
      const dateMatch = itemXml.match(/<pubDate[\s\S]*?>([\s\S]*?)<\/pubDate>/i);

      const title = titleMatch ? cleanHtml(titleMatch[1]) : "";
      const rawUrl = linkMatch ? cleanHtml(linkMatch[1]) : "";
      const summary = descMatch ? cleanHtml(descMatch[1]) : "";

      let publishedAt: string | undefined;
      if (dateMatch) {
        const parsed = Date.parse(cleanHtml(dateMatch[1]));
        if (!isNaN(parsed)) {
          publishedAt = new Date(parsed).toISOString();
        }
      }

      if (title && rawUrl.startsWith("http")) {
        items.push({
          title: title.slice(0, 300),
          url: rawUrl,
          summary: summary.slice(0, 5000),
          publishedAt,
        });
      }
    }
    return items;
  }

  // 2. Try Atom 1.0 <entry> tags
  const atomEntryMatches = xml.match(/<entry[\s\S]*?<\/entry>/gi);
  if (atomEntryMatches && atomEntryMatches.length > 0) {
    for (const entryXml of atomEntryMatches) {
      const titleMatch = entryXml.match(/<title[\s\S]*?>([\s\S]*?)<\/title>/i);
      const linkMatch =
        entryXml.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i) ||
        entryXml.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i) ||
        entryXml.match(/<link[\s\S]*?>([\s\S]*?)<\/link>/i);
      const summaryMatch =
        entryXml.match(/<content[\s\S]*?>([\s\S]*?)<\/content>/i) ||
        entryXml.match(/<summary[\s\S]*?>([\s\S]*?)<\/summary>/i);
      const dateMatch =
        entryXml.match(/<updated[\s\S]*?>([\s\S]*?)<\/updated>/i) ||
        entryXml.match(/<published[\s\S]*?>([\s\S]*?)<\/published>/i);

      const title = titleMatch ? cleanHtml(titleMatch[1]) : "";
      const rawUrl = linkMatch ? (linkMatch[1].startsWith("http") ? linkMatch[1] : cleanHtml(linkMatch[1])) : "";
      const summary = summaryMatch ? cleanHtml(summaryMatch[1]) : "";

      let publishedAt: string | undefined;
      if (dateMatch) {
        const parsed = Date.parse(cleanHtml(dateMatch[1]));
        if (!isNaN(parsed)) {
          publishedAt = new Date(parsed).toISOString();
        }
      }

      if (title && rawUrl.startsWith("http")) {
        items.push({
          title: title.slice(0, 300),
          url: rawUrl,
          summary: summary.slice(0, 5000),
          publishedAt,
        });
      }
    }
  }

  return items;
}

export const scheduledRssIngest = inngest.createFunction(
  {
    id: "scheduled-rss-ingest",
    name: "Scheduled RSS/Feed Ingestion",
    retries: 2,
    concurrency: { limit: 2 },
    triggers: [
      { cron: "0 * * * *" }, // Hourly run
      { event: "knowledge/rss.poll" }, // Manual trigger
    ],
  },
  async ({ event, step }) => {
    const customFeeds = (event.data as { feeds?: RssFeedConfig[] })?.feeds;
    let feedsToPoll = customFeeds && customFeeds.length > 0 ? customFeeds : null;
    if (!feedsToPoll || feedsToPoll.length === 0) {
      try {
        const { getActiveFeeds } = await import("@/lib/knowledge/rss-feed-store");
        feedsToPoll = await getActiveFeeds();
      } catch {
        feedsToPoll = DEFAULT_RSS_FEEDS;
      }
    }

    let totalDiscovered = 0;
    let totalPersisted = 0;
    const feedResults: Array<{ feed: string; itemsFound: number; itemsStored: number; error?: string }> = [];

    for (const feed of feedsToPoll) {
      const stepId = `poll-feed-${feed.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

      const res = await step.run(stepId, async () => {
        try {
          // SSRF guard: reject feeds pointing to internal/private infrastructure
          const safetyCheck = validateUrlSafety(feed.url);
          if (!safetyCheck.safe) {
            return {
              feed: feed.name,
              itemsFound: 0,
              itemsStored: 0,
              error: `SSRF_BLOCKED: ${safetyCheck.reason}`,
            };
          }

          const response = await fetch(feed.url, {
            headers: {
              "User-Agent": "SkillOS Labs Inc-KnowledgeIngest/1.0 (+https://SkillOS Labs Inc.dev/bot; bot@SkillOS Labs Inc.dev)",
              Accept: "application/rss+xml, application/atom+xml, text/xml, application/xml",
            },
            signal: AbortSignal.timeout(15_000),
          });

          if (!response.ok) {
            return {
              feed: feed.name,
              itemsFound: 0,
              itemsStored: 0,
              error: `HTTP ${response.status}: ${response.statusText}`,
            };
          }

          const xml = await response.text();
          const parsedItems = parseRssOrAtomXml(xml);

          if (parsedItems.length === 0) {
            return { feed: feed.name, itemsFound: 0, itemsStored: 0 };
          }

          const now = new Date();
          const expiresAt = feed.ttlDays
            ? new Date(now.getTime() + feed.ttlDays * 24 * 60 * 60 * 1000)
            : null;

          const feedSlug = feed.name.toLowerCase().replace(/\s+/g, "-");
          const knowledgeItems: KnowledgeItem[] = parsedItems.map((pi) => {
            // Stable, URL-derived ID so the persistence upsert deduplicates across cron runs
            const stableId = `rss:${feedSlug}:${pi.url}`;
            return {
              id: stableId,
              sourceId: stableId,
              sourceType: "feed",
              title: pi.title,
              content: pi.summary || `[Article title: ${pi.title}. Available at ${pi.url}]`,
              url: pi.url,
              authorityScore: feed.authorityScore ?? 75,
              publishedAt: pi.publishedAt,
              retrievedAt: now.toISOString(),
              metadata: {
                feedName: feed.name,
                feedCategory: feed.category ?? "general",
                ingestedVia: "scheduled-rss",
              },
            };
          });

          const storedCount = await persistKnowledgeItems(knowledgeItems, {
            expiresAt,
            extraMetadata: { feedName: feed.name, feedUrl: feed.url },
          });

          return {
            feed: feed.name,
            itemsFound: parsedItems.length,
            itemsStored: storedCount,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            feed: feed.name,
            itemsFound: 0,
            itemsStored: 0,
            error: msg,
          };
        }
      });

      feedResults.push(res);
      totalDiscovered += res.itemsFound;
      totalPersisted += res.itemsStored;
    }

    return {
      status: "completed",
      feedsPolled: feedsToPoll.length,
      totalDiscovered,
      totalPersisted,
      feedResults,
    };
  }
);
