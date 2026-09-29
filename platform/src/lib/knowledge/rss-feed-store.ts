/**
 * platform/src/lib/knowledge/rss-feed-store.ts
 *
 * Persistent registry for RSS/Atom feed sources.
 * Supports:
 * 1. Default system feeds (arXiv, MIT Tech Review, Hacker News)
 * 2. Custom user/org-registered feeds
 * 3. SSRF validation before registering any external URL
 * 4. Multi-tier persistence: Redis with in-memory resilient fallback
 * 5. Feed enablement toggles and polling statistics tracking
 */

import { redisGet, redisSet } from "@/lib/redis-client";
import { validateUrlSafety } from "@/lib/security/ssrf-guard";
import type { RssFeedConfig } from "@/lib/inngest/functions/rss-ingest";

export interface ManagedRssFeed extends RssFeedConfig {
  id: string;
  authorityScore: number;
  category: string;
  ttlDays: number;
  isDefault: boolean;
  enabled: boolean;
  createdAt: string;
  lastPolledAt?: string;
  lastItemCount?: number;
  lastError?: string;
}

export const BASE_DEFAULT_FEEDS: ManagedRssFeed[] = [
  {
    id: "arxiv-ai",
    name: "arXiv AI Research",
    url: "https://rss.arxiv.org/rss/cs.AI",
    authorityScore: 92,
    category: "research",
    ttlDays: 180,
    isDefault: true,
    enabled: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "mit-tech-review",
    name: "MIT Technology Review AI",
    url: "https://www.technologyreview.com/feed/",
    authorityScore: 85,
    category: "industry",
    ttlDays: 90,
    isDefault: true,
    enabled: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "hacker-news",
    name: "Hacker News Top",
    url: "https://news.ycombinator.com/rss",
    authorityScore: 72,
    category: "tech-news",
    ttlDays: 30,
    isDefault: true,
    enabled: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const REDIS_FEEDS_KEY = "SkillOS Labs Inc:knowledge:rss_feeds_v1";

// In-memory fallback if Redis is unavailable
const memoryFeedStore: Map<string, ManagedRssFeed> = new Map(
  BASE_DEFAULT_FEEDS.map((f) => [f.url, { ...f }])
);

export function slugifyFeedName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Retrieve all registered RSS feeds (defaults + custom).
 */
export async function getAllFeeds(): Promise<ManagedRssFeed[]> {
  try {
    const raw = await redisGet(REDIS_FEEDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ManagedRssFeed[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Sync memory store
        parsed.forEach((f) => memoryFeedStore.set(f.url, f));
        return parsed;
      }
    }
  } catch (err) {
    console.warn("[rss-feed-store] Failed to load feeds from Redis, using memory store:", err);
  }

  return Array.from(memoryFeedStore.values());
}

/**
 * Retrieve only enabled feeds for ingestion workers.
 */
export async function getActiveFeeds(): Promise<RssFeedConfig[]> {
  const all = await getAllFeeds();
  return all
    .filter((f) => f.enabled)
    .map((f) => ({
      name: f.name,
      url: f.url,
      authorityScore: f.authorityScore,
      category: f.category,
      ttlDays: f.ttlDays,
    }));
}

/**
 * Register a new RSS/Atom feed source.
 * Validates SSRF safety, bounds authority score, and persists to store.
 */
export async function registerFeed(input: {
  name: string;
  url: string;
  category?: string;
  authorityScore?: number;
  ttlDays?: number;
}): Promise<{ success: boolean; feed?: ManagedRssFeed; error?: string }> {
  const trimmedUrl = input.url.trim();
  const trimmedName = input.name.trim();

  if (!trimmedUrl) {
    return { success: false, error: "Feed URL is required." };
  }
  if (!trimmedName) {
    return { success: false, error: "Feed name is required." };
  }

  // 1. SSRF validation
  const ssrfCheck = await validateUrlSafety(trimmedUrl);
  if (!ssrfCheck.safe) {
    return {
      success: false,
      error: `Feed URL rejected by security policy: ${ssrfCheck.reason}`,
    };
  }

  // 2. Check duplicates
  const currentFeeds = await getAllFeeds();
  const existing = currentFeeds.find((f) => f.url.toLowerCase() === trimmedUrl.toLowerCase());
  if (existing) {
    return {
      success: false,
      error: `Feed with URL "${trimmedUrl}" is already registered (${existing.name}).`,
    };
  }

  const authorityScore = Math.max(1, Math.min(100, Math.round(input.authorityScore ?? 75)));
  const ttlDays = Math.max(1, Math.min(365, Math.round(input.ttlDays ?? 90)));
  const category = (input.category ?? "general").trim().toLowerCase();

  const newFeed: ManagedRssFeed = {
    id: `${slugifyFeedName(trimmedName)}-${Date.now().toString(36)}`,
    name: trimmedName,
    url: trimmedUrl,
    authorityScore,
    category,
    ttlDays,
    isDefault: false,
    enabled: true,
    createdAt: new Date().toISOString(),
  };

  const updated = [...currentFeeds, newFeed];
  await saveFeeds(updated);

  return { success: true, feed: newFeed };
}

/**
 * Remove or disable a feed.
 * Default feeds are disabled rather than permanently erased.
 * Custom feeds are deleted.
 */
export async function removeFeed(url: string): Promise<{ success: boolean; error?: string }> {
  const currentFeeds = await getAllFeeds();
  const target = currentFeeds.find((f) => f.url.toLowerCase() === url.trim().toLowerCase());

  if (!target) {
    return { success: false, error: "Feed not found." };
  }

  let updated: ManagedRssFeed[];
  if (target.isDefault) {
    // Disable default feed instead of deletion
    updated = currentFeeds.map((f) =>
      f.url.toLowerCase() === url.trim().toLowerCase() ? { ...f, enabled: false } : f
    );
  } else {
    // Delete custom feed
    updated = currentFeeds.filter((f) => f.url.toLowerCase() !== url.trim().toLowerCase());
    memoryFeedStore.delete(target.url);
  }

  await saveFeeds(updated);
  return { success: true };
}

/**
 * Toggle feed active status.
 */
export async function toggleFeedStatus(
  url: string,
  enabled: boolean
): Promise<{ success: boolean; error?: string }> {
  const currentFeeds = await getAllFeeds();
  const target = currentFeeds.find((f) => f.url.toLowerCase() === url.trim().toLowerCase());

  if (!target) {
    return { success: false, error: "Feed not found." };
  }

  const updated = currentFeeds.map((f) =>
    f.url.toLowerCase() === url.trim().toLowerCase() ? { ...f, enabled } : f
  );

  await saveFeeds(updated);
  return { success: true };
}

/**
 * Update feed polling stats after an Inngest run.
 */
export async function updateFeedPollResult(
  url: string,
  itemCount: number,
  error?: string
): Promise<void> {
  const currentFeeds = await getAllFeeds();
  const updated = currentFeeds.map((f) => {
    if (f.url.toLowerCase() === url.toLowerCase()) {
      return {
        ...f,
        lastPolledAt: new Date().toISOString(),
        lastItemCount: itemCount,
        lastError: error,
      };
    }
    return f;
  });

  await saveFeeds(updated);
}

/**
 * Internal helper to persist feed list to Redis and memory store.
 */
async function saveFeeds(feeds: ManagedRssFeed[]): Promise<void> {
  // Update memory
  memoryFeedStore.clear();
  feeds.forEach((f) => memoryFeedStore.set(f.url, f));

  // Persist to Redis
  try {
    await redisSet(REDIS_FEEDS_KEY, JSON.stringify(feeds));
  } catch (err) {
    console.warn("[rss-feed-store] Failed to persist feeds to Redis:", err);
  }
}
