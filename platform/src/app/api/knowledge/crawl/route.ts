/**
 * POST /api/knowledge/crawl
 *
 * Crawls a website from a root URL, discovers subpages on the same origin,
 * and queues durable Inngest background jobs to extract and ingest each page into
 * the SkillOS Labs Inc Knowledge Document store.
 *
 * Auth: Active user session OR Bearer API key.
 * Concurrency & execution: Inngest durable workers.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { authorizeKnowledgeAdministrator } from "@/lib/knowledge-api-auth";
import { redisSetNx } from "@/lib/redis-client";
import { z } from "zod";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

const crawlSchema = z.object({
  url: z.string().url("Must be a valid HTTP or HTTPS URL"),
  maxPages: z.number().int().min(1).max(10).default(5),
  sourceId: z.string().min(1).max(100).default("site-crawl"),
  authorityScore: z.number().int().min(0).max(100).optional(),
});

/**
 * Extracts same-origin links from HTML content.
 */
function extractLinks(html: string, rootUrl: string, limit: number): string[] {
  const discovered = new Set<string>();
  discovered.add(rootUrl);

  try {
    const root = new URL(rootUrl);
    const linkRegex = /href=["']([^"'#\s>]+)["']/gi;
    let match: RegExpExecArray | null;

    while ((match = linkRegex.exec(html)) !== null && discovered.size < limit) {
      const href = match[1];
      try {
        const resolved = new URL(href, root.origin);
        // Only crawl same origin and http/https protocols
        if (
          resolved.origin === root.origin &&
          (resolved.protocol === "http:" || resolved.protocol === "https:") &&
          !/\.(png|jpg|jpeg|gif|svg|pdf|zip|tar|gz|css|js|woff|woff2)$/i.test(resolved.pathname)
        ) {
          discovered.add(resolved.href);
        }
      } catch {
        // Skip malformed URLs
      }
    }
  } catch {
    // If URL parsing fails, return at least the root
  }

  return Array.from(discovered).slice(0, limit);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authorization = await authorizeKnowledgeAdministrator(request, "write");
  if (!authorization.ok) return errorResponse(authorization.status, authorization.error, authorization.code);
  if (!process.env.TAVILY_API_KEY) {
    return errorResponse(503, "Crawling requires TAVILY_API_KEY. No crawl was queued.", "KNOWLEDGE_EXTRACTION_UNAVAILABLE");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "Request body must be valid JSON.", "INVALID_JSON");
  }

  const parsed = crawlSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join(" ");
    return errorResponse(400, message, "INVALID_BODY");
  }

  const { url, maxPages, sourceId, authorityScore } = parsed.data;

  // SSRF guard: ensure root URL does not point to internal metadata, loopback, or private networks
  const { validateUrlSafety } = await import("@/lib/security/ssrf-guard");
  const safety = validateUrlSafety(url);
  if (!safety.safe) {
    return errorResponse(400, safety.reason ?? "URL violates SSRF safety policy.", "SSRF_PROHIBITED");
  }

  // ── Idempotency guard ────────────────────────────────────────────────────
  // Prevent the same admin user from dispatching concurrent crawl jobs for the
  // same root URL. The Redis lock expires after 60 s — enough time for the
  // Inngest dispatch to complete. Without Redis this fails open (allows through).
  const normalizedUrl = url.toLowerCase().replace(/\/$/, "");
  const crawlLockKey = `crawl:lock:${authorization.userId}:${normalizedUrl}`;
  const acquired = await redisSetNx(crawlLockKey, "1", 60);
  if (!acquired) {
    return errorResponse(
      429,
      "A crawl for this URL is already in progress. Please wait 60 seconds before re-submitting.",
      "CRAWL_IN_PROGRESS"
    );
  }
  // ────────────────────────────────────────────────────────────────────────

  let discoveredUrls: string[] = [url];
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "SkillOS Labs Inc-Crawler/1.0 (+https://founderskillos.xyz/bot)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const html = await res.text();
      discoveredUrls = extractLinks(html, url, maxPages);
    }
  } catch {
    // Fall back to just the root URL if preliminary discovery times out
    discoveredUrls = [url];
  }

  // Revalidate every discovered link; page content is untrusted and may point at
  // loopback, private, link-local, or cloud metadata addresses.
  discoveredUrls = discoveredUrls.filter((targetUrl) => validateUrlSafety(targetUrl).safe);
  if (discoveredUrls.length === 0) {
    return errorResponse(400, "The crawl discovered no publicly reachable URLs.", "SSRF_PROHIBITED");
  }

  try {
    const events = discoveredUrls.map((targetUrl) => ({
      name: "knowledge/document.ingested" as const,
      data: {
        url: targetUrl,
        sourceId: `${sourceId}:${new URL(targetUrl).hostname}`,
        authorityScore,
        metadata: {
          rootUrl: url,
          crawlDispatchedAt: new Date().toISOString(),
          requestedBy: authorization.userId,
        },
      },
    }));

    await inngest.send(events);

    return NextResponse.json(
      {
        status: "queued",
        rootUrl: url,
        pagesQueued: discoveredUrls.length,
        urls: discoveredUrls,
        message: `Successfully dispatched ${discoveredUrls.length} page(s) to Inngest background workers for extraction and ingestion.`,
      },
      { status: 202 }
    );
  } catch (err) {
    console.error("[crawl/route] Failed to dispatch Inngest crawl events:", err);
    return errorResponse(503, "Failed to dispatch crawl background jobs to Inngest engine.", "INNGEST_DISPATCH_FAILED");
  }
}
