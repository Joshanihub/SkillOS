/**
 * platform/src/app/api/knowledge/feeds/route.ts
 *
 * REST API for Knowledge Source Management (RSS/Atom Feeds).
 *
 * Endpoints:
 * - GET: List all configured RSS feeds with document counts and status
 * - POST: Register a new RSS feed (SSRF-guarded, optional immediate poll)
 * - DELETE: Remove a custom feed or disable a default feed
 * - PATCH: Toggle active/enabled status of a feed
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import {
  getAllFeeds,
  registerFeed,
  removeFeed,
  toggleFeedStatus,
  slugifyFeedName,
} from "@/lib/knowledge/rss-feed-store";

async function verifyKnowledgeAdmin(): Promise<{ authorized: boolean; status: number; message: string }> {
  let session = null;
  try {
    session = await auth();
  } catch (err) {
    console.error("[api/knowledge/feeds] Session resolution error:", err);
  }

  if (!session?.user?.id) {
    return { authorized: false, status: 401, message: "Authentication required." };
  }

  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return { authorized: false, status: 403, message: "Administrative access required." };
  }

  return { authorized: true, status: 200, message: "OK" };
}

export async function GET(): Promise<NextResponse> {
  const authResult = await verifyKnowledgeAdmin();
  if (!authResult.authorized) {
    return NextResponse.json({ error: authResult.message }, { status: authResult.status });
  }

  try {
    const feeds = await getAllFeeds();

    // Query document counts per feed in parallel
    const feedsWithCounts = await Promise.all(
      feeds.map(async (feed) => {
        const slug = slugifyFeedName(feed.name);
        try {
          const docCount = await prisma.knowledgeDocument.count({
            where: {
              OR: [
                { sourceId: `rss-${slug}` },
                { sourceId: slug },
                { sourceId: { startsWith: `rss:${slug}` } },
              ],
            },
          });
          return { ...feed, documentCount: docCount };
        } catch {
          return { ...feed, documentCount: 0 };
        }
      })
    );

    return NextResponse.json({
      feeds: feedsWithCounts,
      stats: {
        total: feeds.length,
        enabled: feeds.filter((f) => f.enabled).length,
        disabled: feeds.filter((f) => !f.enabled).length,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch feeds";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await verifyKnowledgeAdmin();
  if (!authResult.authorized) {
    return NextResponse.json({ error: authResult.message }, { status: authResult.status });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      url?: string;
      category?: string;
      authorityScore?: number;
      ttlDays?: number;
      pollNow?: boolean;
    };

    if (!body.name || !body.url) {
      return NextResponse.json(
        { error: "Both 'name' and 'url' parameters are required." },
        { status: 400 }
      );
    }

    const regResult = await registerFeed({
      name: body.name,
      url: body.url,
      category: body.category,
      authorityScore: body.authorityScore,
      ttlDays: body.ttlDays,
    });

    if (!regResult.success || !regResult.feed) {
      return NextResponse.json({ error: regResult.error || "Failed to register feed." }, { status: 400 });
    }

    // Optional immediate poll dispatch
    let pollDispatched = false;
    if (body.pollNow) {
      try {
        await inngest.send({
          name: "knowledge/rss.poll",
          data: {
            feeds: [
              {
                name: regResult.feed.name,
                url: regResult.feed.url,
                authorityScore: regResult.feed.authorityScore,
                category: regResult.feed.category,
                ttlDays: regResult.feed.ttlDays,
              },
            ],
          },
        });
        pollDispatched = true;
      } catch (inngestErr) {
        console.warn("[api/knowledge/feeds] Failed to dispatch immediate poll:", inngestErr);
      }
    }

    return NextResponse.json({
      success: true,
      feed: regResult.feed,
      pollDispatched,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const authResult = await verifyKnowledgeAdmin();
  if (!authResult.authorized) {
    return NextResponse.json({ error: authResult.message }, { status: authResult.status });
  }

  const { searchParams } = new URL(request.url);
  let url = searchParams.get("url");

  if (!url) {
    const body = (await request.json().catch(() => ({}))) as { url?: string };
    url = body.url ?? null;
  }

  if (!url) {
    return NextResponse.json({ error: "Missing 'url' parameter to delete." }, { status: 400 });
  }

  const removeResult = await removeFeed(url);
  if (!removeResult.success) {
    return NextResponse.json({ error: removeResult.error || "Failed to remove feed." }, { status: 404 });
  }

  return NextResponse.json({ success: true, removedUrl: url });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const authResult = await verifyKnowledgeAdmin();
  if (!authResult.authorized) {
    return NextResponse.json({ error: authResult.message }, { status: authResult.status });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      url?: string;
      enabled?: boolean;
    };

    if (!body.url || typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { error: "Both 'url' and boolean 'enabled' are required." },
        { status: 400 }
      );
    }

    const toggleResult = await toggleFeedStatus(body.url, body.enabled);
    if (!toggleResult.success) {
      return NextResponse.json({ error: toggleResult.error || "Failed to update feed." }, { status: 404 });
    }

    return NextResponse.json({ success: true, url: body.url, enabled: body.enabled });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
