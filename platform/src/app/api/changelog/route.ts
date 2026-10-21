import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { createErrorResponse, classifyError, logServerError } from "@/lib/api-response";
import { publishChangelogUpdateEvents } from "@/lib/changelog-update-events";

export const dynamic = "force-dynamic";

const CHANGE_TYPES = ["FEATURE", "FIX", "SECURITY", "BREAKING", "IMPROVEMENT", "GOVERNANCE", "DOCS"] as const;
const VISIBILITY_VALUES = ["PUBLIC", "INTERNAL", "all"] as const;
const sectionSchema = z.string().trim().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/i, "Section must use letters, numbers, underscores, or hyphens.");

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(CHANGE_TYPES).optional(),
  section: sectionSchema.optional(),
  /**
   * Visibility filter.
   * Non-admin callers: this param is ignored; PUBLIC is always enforced.
   * Admin callers: "all" returns both tiers; "INTERNAL" returns only hidden entries.
   */
  visibility: z.enum(VISIBILITY_VALUES).optional(),
});

const createEntrySchema = z.object({
  version: z.string().trim().min(1).max(32).regex(/^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/, "Version must use semantic versioning, for example 1.4.0."),
  releaseDate: z.coerce.date().optional(),
  type: z.enum(CHANGE_TYPES),
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().min(1).max(8_000),
  technicalDetails: z.string().trim().min(1).max(20_000).optional(),
  affectedSections: z.array(sectionSchema).max(20).default([]),
  repairRef: z.string().trim().min(1).max(80).optional(),
  buildRef: z.string().trim().min(1).max(80).optional(),
  isBreaking: z.boolean().default(false),
  commitHash: z.string().trim().regex(/^[0-9a-f]{7,64}$/i, "Commit hash must be hexadecimal.").optional(),
  /**
   * Visibility for this entry. Defaults to PUBLIC for manually authored entries.
   * Set to INTERNAL to prevent this entry from appearing on the public changelog page.
   */
  visibility: z.enum(["PUBLIC", "INTERNAL"]).default("PUBLIC"),
});

/**
 * Lists changelog entries.
 * Public / unauthenticated callers always see only PUBLIC entries.
 * Authenticated admins may pass ?visibility=all or ?visibility=INTERNAL.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const parsedQuery = listQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsedQuery.success) {
    return NextResponse.json({ error: parsedQuery.error.issues[0]?.message ?? "Invalid query.", code: "INVALID_QUERY" }, { status: 400 });
  }

  // Resolve caller role for visibility gating; auth failure is treated as public caller
  let callerRole: string | undefined;
  try {
    const session = await auth();
    callerRole = session?.user?.role;
  } catch {
    // intentionally swallowed — public callers proceed without auth
  }

  const isAdmin = callerRole === "admin";
  const { page, limit, type, section, visibility } = parsedQuery.data;

  // Non-admins always see PUBLIC only regardless of the ?visibility param
  let visibilityFilter: Record<string, unknown>;
  if (!isAdmin) {
    visibilityFilter = { visibility: "PUBLIC" };
  } else if (visibility === "all" || visibility === undefined) {
    visibilityFilter = {}; // admins see all tiers by default
  } else {
    visibilityFilter = { visibility }; // admin requested a specific tier
  }

  const where = {
    ...visibilityFilter,
    ...(type ? { type } : {}),
    ...(section ? { affectedSections: { has: section } } : {}),
  };

  try {
    const [entries, total] = await Promise.all([
      withCircuitBreaker(() =>
        prisma.changelogEntry.findMany({
          where,
          orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        })
      ),
      withCircuitBreaker(() =>
        prisma.changelogEntry.count({ where })
      ),
    ]);
    // Admin views must never be served from a shared public cache
    const cacheHeader = isAdmin ? "no-store" : "public, max-age=60, s-maxage=300";
    return NextResponse.json(
      { entries, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
      { headers: { "Cache-Control": cacheHeader } },
    );
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/changelog",
      requestId: classified.requestId,
      method: "GET",
    });
    return createErrorResponse(classified.code, {
      requestId: classified.requestId,
      message: "Changelog is temporarily unavailable.",
    });
  }
}

/** Creates a manually authored release note. Admin-only. Always tagged source=MANUAL. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let session: { user: { id?: string; role?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[changelog] Unable to resolve authentication.", { errorType: error instanceof Error ? error.name : "unknown" });
  }
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required.", code: "UNAUTHENTICATED" }, { status: 401 });
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN" }, { status: 403 });

  const parsedBody = createEntrySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) {
    return NextResponse.json({ error: parsedBody.error.issues[0]?.message ?? "Invalid changelog entry.", code: "INVALID_BODY" }, { status: 400 });
  }

  try {
    const entry = await withCircuitBreaker(() => prisma.$transaction(async (transaction) => {
      const createdEntry = await transaction.changelogEntry.create({
        data: { ...parsedBody.data, source: "MANUAL" },
      });
      await publishChangelogUpdateEvents(transaction, createdEntry, "MANUAL", session.user.id);
      return createdEntry;
    }));
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/changelog",
      requestId: classified.requestId,
      method: "POST",
      userId: session.user.id,
    });
    return createErrorResponse(classified.code, {
      requestId: classified.requestId,
      message: "Changelog entry could not be created.",
    });
  }
}
