/**
 * platform/src/app/api/knowledge/route.ts
 *
 * BQ-09: Knowledge Management API
 *
 * Provides querying, searching, stats, manual ingestion trigger,
 * and deletion of KnowledgeDocument records.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { inngest } from "@/lib/inngest/client";
import { isAccountActive } from "@/lib/account-status";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

async function resolveIdentity(request: NextRequest): Promise<{ userId: string } | null> {
  const session = await auth();
  if (session?.user?.id) return { userId: session.user.id };

  const authHeader = request.headers.get("Authorization");
  const rawKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (!rawKey) return null;

  const { createHash } = await import("crypto");
  const keyHash = createHash("sha256").update(rawKey).digest("hex");

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash },
    select: { userId: true, revokedAt: true, expiresAt: true, user: { select: { accountStatus: true } } },
  });

  if (!apiKey || apiKey.revokedAt || !isAccountActive(apiKey.user.accountStatus)) return null;
  if (apiKey.expiresAt && apiKey.expiresAt < new Date()) return null;

  return { userId: apiKey.userId };
}

async function isKnowledgeAdministrator(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, platformOwnership: { select: { id: true } } } });
  return user?.role === "admin" || Boolean(user?.platformOwnership);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const identity = await resolveIdentity(request);
  if (!identity) {
    return errorResponse(401, "Authentication required.", "UNAUTHORIZED");
  }
  if (!await isKnowledgeAdministrator(identity.userId)) {
    return errorResponse(403, "Knowledge administration access required.", "FORBIDDEN");
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const sourceType = searchParams.get("sourceType")?.trim() || "";
  const status = searchParams.get("status")?.trim() || "all";
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));
  const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10));

  const now = new Date();

  const whereConditions: Array<Record<string, unknown>> = [];

  if (q) {
    whereConditions.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { content: { contains: q, mode: "insensitive" } },
        { url: { contains: q, mode: "insensitive" } },
        { sourceId: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  if (sourceType && sourceType !== "all") {
    whereConditions.push({ sourceType });
  }

  if (status === "active") {
    whereConditions.push({
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    });
  } else if (status === "expired") {
    whereConditions.push({
      expiresAt: { lte: now },
    });
  }

  const where = whereConditions.length > 0 ? { AND: whereConditions } : {};

  try {
    const [total, items] = await Promise.all([
      prisma.knowledgeDocument.count({ where }),
      prisma.knowledgeDocument.findMany({
        where,
        orderBy: [{ retrievedAt: "desc" }],
        take: limit,
        skip: offset,
        select: {
          id: true,
          sourceId: true,
          sourceType: true,
          title: true,
          url: true,
          authorityScore: true,
          publishedAt: true,
          retrievedAt: true,
          expiresAt: true,
          content: true,
          metadata: true,
        },
      }),
    ]);

    return NextResponse.json({
      items,
      total,
      limit,
      offset,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database query failed";
    return errorResponse(500, message, "DB_ERROR");
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const identity = await resolveIdentity(request);
  if (!identity) {
    return errorResponse(401, "Authentication required.", "UNAUTHORIZED");
  }
  if (!await isKnowledgeAdministrator(identity.userId)) {
    return errorResponse(403, "Knowledge administration access required.", "FORBIDDEN");
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return errorResponse(400, "Missing document id parameter.", "INVALID_INPUT");
  }

  try {
    const deleted = await prisma.knowledgeDocument.delete({
      where: { id },
    });

    return NextResponse.json({
      deleted: true,
      id: deleted.id,
      title: deleted.title,
    });
  } catch {
    return errorResponse(404, "Document not found or already deleted.", "NOT_FOUND");
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const identity = await resolveIdentity(request);
  if (!identity) {
    return errorResponse(401, "Authentication required.", "UNAUTHORIZED");
  }
  if (!await isKnowledgeAdministrator(identity.userId)) {
    return errorResponse(403, "Knowledge administration access required.", "FORBIDDEN");
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = body?.action;

    if (action === "poll_feeds") {
      await inngest.send({
        name: "knowledge/rss.poll",
        data: {},
      });

      return NextResponse.json({
        status: "queued",
        message: "Scheduled RSS poll job dispatched via Inngest.",
      });
    }

    return errorResponse(400, "Unsupported action. Valid actions: 'poll_feeds'.", "INVALID_ACTION");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed";
    return errorResponse(500, message, "INTERNAL_ERROR");
  }
}
