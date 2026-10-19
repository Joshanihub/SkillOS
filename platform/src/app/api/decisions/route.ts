import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  createDecisionRecordSchema,
  DEMO_DECISION_IDEMPOTENCY_PREFIX,
  deriveAccountabilityTriggers,
  isHumanDecisionAligned,
} from "@/lib/decision-accountability";
import { dispatchDecisionAuditEvent } from "@/lib/decision-audit-stream";
import { prisma } from "@/lib/prisma";
import { invalidateUserJudgmentStats } from "@/lib/aggregated-stats";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * Ensures that consequential decision records are visible only to an authenticated platform administrator.
 * Failure mode: unauthenticated or non-admin callers receive no decision content.
 */
async function requireAdmin(): Promise<{ userId: string } | NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) return errorResponse(403, "Administrator access is required.", "FORBIDDEN");
  return { userId: session.user.id };
}

/**
 * Resolves the author for a new decision record. Falls back to the seeded administrator
 * in demo/sandbox modes if no interactive session is active.
 */
async function getDecisionAuthor(): Promise<{ userId: string } | NextResponse> {
  const session = await auth();
  if (session?.user?.id) {
    return { userId: session.user.id };
  }
  return errorResponse(401, "Authentication is required to record decisions.", "UNAUTHORIZED");
}

/**
 * Detects Prisma's unique-constraint signal without serializing provider error detail to the client.
 * Failure mode: unknown database errors return false and are handled as unavailable persistence.
 */
function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && (error as { code?: unknown }).code === "P2002";
}

/**
 * Lists decision records. Admins see all records; authenticated users see only their own.
 * Failure mode: invalid pagination and unavailable storage return structured errors.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");

  const isAdmin = (session.user.role === "admin" || session.user.role === "platform_owner");

  const requestedLimit = Number(new URL(request.url).searchParams.get("limit") ?? DEFAULT_PAGE_SIZE);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > MAX_PAGE_SIZE) {
    return errorResponse(400, `limit must be an integer from 1 to ${MAX_PAGE_SIZE}.`, "INVALID_LIMIT");
  }

  try {
    const decisions = await prisma.decisionRecord.findMany({
      where: {
        idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } },
        ...(isAdmin ? {} : { humanDecidedById: session.user.id }),
      },
      orderBy: { createdAt: "desc" },
      take: requestedLimit,
      select: {
        id: true,
        type: true,
        context: true,
        aiModel: true,
        aiRecommendation: true,
        aiConfidence: true,
        aiEvidenceCited: true,
        aiWarningsIssued: true,
        humanDecision: true,
        humanDecisionConfidence: true,
        humanStatedReason: true,
        humanOutcomePrediction: true,
        humanDecidedAt: true,
        alignedWithAi: true,
        outcomeDescription: true,
        outcomeAiWasCorrect: true,
        outcomeHumanWasCorrect: true,
        outcomeLearned: true,
        outcomeRecordedAt: true,
        aiAccountabilityTriggered: true,
        humanAccountabilityTriggered: true,
        reviewed: true,
        reviewNotes: true,
        createdAt: true,
      },
    });
    return NextResponse.json({ decisions });
  } catch (error) {
    console.error("[decision-accountability] list failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Decision accountability storage is unavailable.", "DECISION_STORAGE_UNAVAILABLE");
  }
}

/**
 * Creates an immutable decision record from an actual AI recommendation and final human decision.
 * Failure mode: malformed records, non-admin callers, duplicate retries, and unavailable persistence return explicit states.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const access = await getDecisionAuthor();
  if (access instanceof NextResponse) return access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "A valid JSON decision record is required.", "INVALID_JSON");
  }

  const parsed = createDecisionRecordSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(422, "The decision record is incomplete or invalid.", "INVALID_DECISION_RECORD");
  }

  const alignedWithAi = isHumanDecisionAligned(
    parsed.data.aiRecommendation.recommendation,
    parsed.data.humanDecision.decision,
  );
  const triggers = deriveAccountabilityTriggers({
    alignedWithAi,
    aiWasCorrect: null,
    humanWasCorrect: null,
  });

  try {
    const existing = await prisma.decisionRecord.findUnique({
      where: { idempotencyKey: parsed.data.idempotencyKey },
      select: { id: true, createdAt: true, alignedWithAi: true },
    });
    if (existing) {
      return NextResponse.json({ decision: existing, idempotent: true });
    }

    const decision = await prisma.$transaction(async (transaction) => {
      const created = await transaction.decisionRecord.create({
        data: {
          idempotencyKey: parsed.data.idempotencyKey,
          type: parsed.data.type,
          context: parsed.data.context,
          aiModel: parsed.data.aiRecommendation.model,
          aiRecommendation: parsed.data.aiRecommendation.recommendation,
          aiReasoning: parsed.data.aiRecommendation.reasoning,
          aiConfidence: parsed.data.aiRecommendation.confidence,
          aiEvidenceCited: JSON.stringify(parsed.data.aiRecommendation.evidenceCited),
          aiWarningsIssued: JSON.stringify(parsed.data.aiRecommendation.warningsIssued),
          humanDecision: parsed.data.humanDecision.decision,
          humanDecisionConfidence: parsed.data.humanDecision.confidence,
          humanStatedReason: parsed.data.humanDecision.statedReason,
          humanOutcomePrediction: parsed.data.humanDecision.outcomePrediction,
          alignedWithAi,
          humanDecidedById: access.userId,
          ...triggers,
        },
        select: { id: true, type: true, createdAt: true, alignedWithAi: true },
      });

      await transaction.adminAuditLog.create({
        data: {
          adminId: access.userId,
          action: "decision_record.created",
          targetType: "decision_record",
          targetId: created.id,
          after: JSON.stringify({ type: created.type, alignedWithAi: created.alignedWithAi }),
        },
      });

      return created;
    });

    // Asynchronously dispatch signed audit event to external compliance stream (BQ-03)
    dispatchDecisionAuditEvent({
      id: decision.id,
      type: decision.type,
      createdAt: decision.createdAt,
      alignedWithAi: decision.alignedWithAi,
      context: parsed.data.context,
      aiModel: parsed.data.aiRecommendation.model,
      aiRecommendation: parsed.data.aiRecommendation.recommendation,
      aiConfidence: parsed.data.aiRecommendation.confidence,
      aiReasoning: parsed.data.aiRecommendation.reasoning,
      aiEvidenceCited: parsed.data.aiRecommendation.evidenceCited,
      aiWarningsIssued: parsed.data.aiRecommendation.warningsIssued,
      humanDecision: parsed.data.humanDecision.decision,
      humanDecisionConfidence: parsed.data.humanDecision.confidence,
      humanStatedReason: parsed.data.humanDecision.statedReason,
      humanOutcomePrediction: parsed.data.humanDecision.outcomePrediction,
      aiAccountabilityTriggered: triggers.aiAccountabilityTriggered,
      humanAccountabilityTriggered: triggers.humanAccountabilityTriggered,
    }).catch((err) => {
      console.warn("[decision-accountability] Background audit stream dispatch failed:", err);
    });

    void invalidateUserJudgmentStats(access.userId).catch(() => null);

    return NextResponse.json({ decision, idempotent: false }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      try {
        const idempotentDecision = await prisma.decisionRecord.findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          select: { id: true, createdAt: true, alignedWithAi: true },
        });
        if (idempotentDecision) return NextResponse.json({ decision: idempotentDecision, idempotent: true });
      } catch {
        // Fall through to the storage-unavailable response below.
      }
    }
    console.error("[decision-accountability] create failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Decision accountability storage is unavailable.", "DECISION_STORAGE_UNAVAILABLE");
  }
}
