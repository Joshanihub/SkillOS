import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { buildProjectIntelligenceSnapshot, serializeProjectIntelligenceSources } from "@/lib/project-intelligence";
import { prisma } from "@/lib/prisma";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";
import { getMemoryReadWhere } from "@/lib/memory-access";

const refreshSchema = z.object({
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{16,128}$/),
}).strict();

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && (error as { code?: unknown }).code === "P2002";
}

/**
 * Generates a user-scoped PID snapshot from current persisted records.
 * Failure mode: duplicate retries return the existing caller-owned snapshot; unavailable storage returns a structured error and no snapshot is claimed.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "A valid JSON request is required.", "INVALID_JSON");
  }
  const parsed = refreshSchema.safeParse(body);
  if (!parsed.success) return errorResponse(422, "A valid idempotency key is required.", "INVALID_PID_REFRESH");

  try {
    const record = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.projectIntelligenceRecord.findUnique({
        where: { idempotencyKey: parsed.data.idempotencyKey },
        select: { id: true, userId: true, content: true, sources: true, createdAt: true },
      });
      if (existing) return { kind: "EXISTING" as const, record: existing };

      const [memories, decisions] = await Promise.all([
        transaction.memoryRecord.findMany({
          where: getMemoryReadWhere(session.user.id),
          orderBy: { timestamp: "desc" },
          take: 50,
          select: { id: true, title: true, category: true, content: true, timestamp: true },
        }),
        transaction.decisionRecord.findMany({
          where: { humanDecidedById: session.user.id, idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } },
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            type: true,
            context: true,
            aiRecommendation: true,
            aiConfidence: true,
            humanDecision: true,
            alignedWithAi: true,
            outcomeRecordedAt: true,
            outcomeAiWasCorrect: true,
            outcomeHumanWasCorrect: true,
            createdAt: true,
          },
        }),
      ]);
      const snapshot = buildProjectIntelligenceSnapshot({ generatedAt: new Date(), memories, decisions });
      const created = await transaction.projectIntelligenceRecord.create({
        data: {
          idempotencyKey: parsed.data.idempotencyKey,
          userId: session.user.id,
          content: snapshot.content,
          sources: serializeProjectIntelligenceSources(snapshot.sources),
        },
        select: { id: true, userId: true, content: true, sources: true, createdAt: true },
      });
      return { kind: "CREATED" as const, record: created };
    });

    if (record.record.userId !== session.user.id) {
      return errorResponse(409, "This idempotency key is already associated with another account.", "IDEMPOTENCY_KEY_CONFLICT");
    }
    return NextResponse.json({ pid: { ...record.record, sources: JSON.parse(record.record.sources) }, idempotent: record.kind === "EXISTING" }, record.kind === "CREATED" ? { status: 201 } : undefined);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      try {
        const existing = await prisma.projectIntelligenceRecord.findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          select: { id: true, userId: true, content: true, sources: true, createdAt: true },
        });
        if (existing?.userId === session.user.id) {
          return NextResponse.json({ pid: { ...existing, sources: JSON.parse(existing.sources) }, idempotent: true });
        }
      } catch {
        // Fall through to the unavailable response below.
      }
    }
    console.error("[project-intelligence] refresh failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Project Intelligence storage is unavailable.", "PID_STORAGE_UNAVAILABLE");
  }
}
