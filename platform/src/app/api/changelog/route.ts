import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const CHANGE_TYPES = ["FEATURE", "FIX", "SECURITY", "BREAKING", "IMPROVEMENT", "GOVERNANCE", "DOCS"] as const;
const sectionSchema = z.string().trim().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/i, "Section must use letters, numbers, underscores, or hyphens.");

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(CHANGE_TYPES).optional(),
  section: sectionSchema.optional(),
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
});

/** Lists public, operator-authored release notes without exposing account data. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const parsedQuery = listQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsedQuery.success) {
    return NextResponse.json({ error: parsedQuery.error.issues[0]?.message ?? "Invalid query.", code: "INVALID_QUERY" }, { status: 400 });
  }

  const { page, limit, type, section } = parsedQuery.data;
  const where = {
    ...(type ? { type } : {}),
    ...(section ? { affectedSections: { has: section } } : {}),
  };

  try {
    const [entries, total] = await Promise.all([
      prisma.changelogEntry.findMany({
        where,
        orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.changelogEntry.count({ where }),
    ]);
    return NextResponse.json({ entries, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
    });
  } catch (error) {
    console.error("[changelog] Unable to list entries.", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Changelog is temporarily unavailable.", code: "CHANGELOG_UNAVAILABLE" }, { status: 503 });
  }
}

/** Creates a release note. Failure mode: returns a structured non-success response and writes no entry. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let session: { user: { id?: string; role?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[changelog] Unable to resolve authentication.", { errorType: error instanceof Error ? error.name : "unknown" });
  }
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required.", code: "UNAUTHENTICATED" }, { status: 401 });
  if (session.user.role !== "admin") return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN" }, { status: 403 });

  const parsedBody = createEntrySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) {
    return NextResponse.json({ error: parsedBody.error.issues[0]?.message ?? "Invalid changelog entry.", code: "INVALID_BODY" }, { status: 400 });
  }

  try {
    const entry = await prisma.changelogEntry.create({ data: parsedBody.data });
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    console.error("[changelog] Unable to create entry.", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Changelog entry could not be created.", code: "CHANGELOG_UNAVAILABLE" }, { status: 503 });
  }
}
