import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  createFounderKnowledgeItem,
  FOUNDER_KNOWLEDGE_SOURCE_TYPES,
  FOUNDER_KNOWLEDGE_VISIBILITIES,
  FounderKnowledgeConfigurationError,
  resolveFounderKnowledgeOwnerId,
  toFounderKnowledgeClientItem,
} from "@/lib/founder-knowledge";

const ShareSchema = z.object({
  sourceType: z.enum(FOUNDER_KNOWLEDGE_SOURCE_TYPES),
  sourceUrl: z.string().url().max(2_000).optional(),
  rawContent: z.string().trim().max(50_000).optional(),
  topics: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  linkedSkills: z.array(z.string().trim().min(1).max(128)).max(20).default([]),
  visibility: z.enum(FOUNDER_KNOWLEDGE_VISIBILITIES).default("personal"),
}).strict();

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ownerId = await resolveFounderKnowledgeOwnerId(request);
  if (!ownerId) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });

  const visibility = request.nextUrl.searchParams.get("visibility");
  if (visibility && !FOUNDER_KNOWLEDGE_VISIBILITIES.includes(visibility as typeof FOUNDER_KNOWLEDGE_VISIBILITIES[number])) {
    return NextResponse.json({ error: "Invalid visibility", code: "INVALID_QUERY" }, { status: 400 });
  }

  const items = await prisma.founderKnowledgeItem.findMany({
    where: { ownerId, ...(visibility ? { visibility } : {}) },
    orderBy: { sharedAt: "desc" },
    take: 100,
  });
  return NextResponse.json({ items: items.map(toFounderKnowledgeClientItem) });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const ownerId = await resolveFounderKnowledgeOwnerId(request);
  if (!ownerId) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = ShareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid knowledge share", code: "INVALID_BODY", details: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const item = await createFounderKnowledgeItem({ ownerId, ...parsed.data });
    return NextResponse.json({ item: toFounderKnowledgeClientItem(item), status: "queued" }, { status: 202 });
  } catch (error) {
    if (error instanceof FounderKnowledgeConfigurationError) {
      return NextResponse.json({ error: error.message, code: "KNOWLEDGE_SHARE_UNAVAILABLE" }, { status: 503 });
    }
    console.error("[founder-knowledge] unable to queue knowledge share", error);
    return NextResponse.json({ error: "Knowledge share could not be queued", code: "KNOWLEDGE_SHARE_FAILED" }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const ownerId = await resolveFounderKnowledgeOwnerId(request);
  if (!ownerId) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });

  const itemId = request.nextUrl.searchParams.get("itemId")?.trim();
  if (!itemId) return NextResponse.json({ error: "itemId is required", code: "INVALID_INPUT" }, { status: 400 });

  const item = await prisma.founderKnowledgeItem.findFirst({ where: { id: itemId, ownerId } });
  if (!item) return NextResponse.json({ error: "Knowledge item not found", code: "NOT_FOUND" }, { status: 404 });

  await prisma.founderKnowledgeItem.delete({ where: { id: item.id } });
  return NextResponse.json({ deleted: true, itemId: item.id });
}
