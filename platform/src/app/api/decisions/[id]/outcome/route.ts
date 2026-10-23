import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import {
  classifyDecisionScenario,
  completeDecisionReviewSchema,
  deriveAccountabilityTriggers,
  recordDecisionOutcomeSchema,
} from "@/lib/decision-accountability";
import { prisma } from "@/lib/prisma";
import { invalidateUserJudgmentStats } from "@/lib/aggregated-stats";

type RouteContext = { params: Promise<{ id: string }> };

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * Detects Prisma's unique-constraint signal without exposing database error detail to callers.
 * Failure mode: provider errors without that code are handled as unavailable persistence.
 */
function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && (error as { code?: unknown }).code === "P2002";
}

/**
 * Records a caller-reported outcome once. Owners can update their own records; administrators can update any record.
 * Failure mode: retries with the same key are idempotent; competing or subsequent outcomes are rejected instead of overwritten.
 */
export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");
  const canAccessAllRecords = session.user.role === "admin" || session.user.role === "platform_owner";

  const { id } = await context.params;
  if (!/^[a-zA-Z0-9]{20,64}$/.test(id)) {
    return errorResponse(400, "A valid decision identifier is required.", "INVALID_DECISION_ID");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "A valid JSON outcome is required.", "INVALID_JSON");
  }

  const parsed = recordDecisionOutcomeSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(422, "The decision outcome is incomplete or invalid.", "INVALID_DECISION_OUTCOME");
  }
  const outcomePayloadHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");

  try {
    const outcomeResult = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.decisionRecord.findUnique({
        where: { id },
        select: {
          id: true,
          type: true,
          humanDecidedById: true,
          aiRecommendation: true,
          alignedWithAi: true,
          outcomeRecordedAt: true,
          outcomeIdempotencyKey: true,
          outcomePayloadHash: true,
        },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (!canAccessAllRecords && existing.humanDecidedById !== session.user.id) return { kind: "NOT_FOUND" as const };
      if (existing.aiRecommendation === null && parsed.data.aiWasCorrect !== null) return { kind: "AI_NOT_PRESENT" as const };
      if (existing.outcomeRecordedAt) {
        return existing.outcomeIdempotencyKey === parsed.data.outcomeIdempotencyKey
          && (!existing.outcomePayloadHash || existing.outcomePayloadHash === outcomePayloadHash)
          ? { kind: "IDEMPOTENT" as const, decision: existing }
          : { kind: existing.outcomeIdempotencyKey === parsed.data.outcomeIdempotencyKey ? "IDEMPOTENCY_KEY_REUSED" as const : "ALREADY_RECORDED" as const };
      }

      const triggers = deriveAccountabilityTriggers({
        alignedWithAi: existing.alignedWithAi,
        aiWasCorrect: parsed.data.aiWasCorrect,
        humanWasCorrect: parsed.data.humanWasCorrect,
      });
      const outcomeRecordedAt = new Date();
      const updated = await transaction.decisionRecord.updateMany({
        where: { id, outcomeRecordedAt: null, ...(canAccessAllRecords ? {} : { humanDecidedById: session.user.id }) },
        data: {
          outcomeIdempotencyKey: parsed.data.outcomeIdempotencyKey,
          outcomePayloadHash,
          outcomeDescription: parsed.data.outcomeDescription,
          outcomeAiWasCorrect: parsed.data.aiWasCorrect,
          outcomeHumanWasCorrect: parsed.data.humanWasCorrect,
          outcomeLearned: parsed.data.whatWeLearned,
          outcomeRecordedAt,
          outcomeRecordedById: session.user.id,
          ...triggers,
        },
      });

      if (updated.count === 0) {
        const recorded = await transaction.decisionRecord.findUnique({
          where: { id },
          select: { id: true, outcomeRecordedAt: true, outcomeIdempotencyKey: true, outcomePayloadHash: true },
        });
        if (recorded?.outcomeRecordedAt && recorded.outcomeIdempotencyKey === parsed.data.outcomeIdempotencyKey) {
          return recorded.outcomePayloadHash && recorded.outcomePayloadHash !== outcomePayloadHash
            ? { kind: "IDEMPOTENCY_KEY_REUSED" as const }
            : { kind: "IDEMPOTENT" as const, decision: recorded };
        }
        return { kind: "ALREADY_RECORDED" as const };
      }

      const scenario = classifyDecisionScenario({
        alignedWithAi: existing.alignedWithAi,
        outcomeRecordedAt,
        aiWasCorrect: parsed.data.aiWasCorrect,
        humanWasCorrect: parsed.data.humanWasCorrect,
      });
      await transaction.adminAuditLog.create({
        data: {
          adminId: session.user.id,
          action: "decision_record.outcome_recorded",
          targetType: "decision_record",
          targetId: existing.id,
          after: JSON.stringify({
            scenario,
            aiAccountabilityTriggered: triggers.aiAccountabilityTriggered,
            humanAccountabilityTriggered: triggers.humanAccountabilityTriggered,
          }),
        },
      });

      return {
        kind: "RECORDED" as const,
        ownerId: existing.humanDecidedById,
        decision: {
          id: existing.id,
          type: existing.type,
          outcomeRecordedAt,
          scenario,
          ...triggers,
        },
      };
    });

    if (outcomeResult.kind === "NOT_FOUND") {
      return errorResponse(404, "Decision record not found.", "DECISION_NOT_FOUND");
    }
    if (outcomeResult.kind === "AI_NOT_PRESENT") {
      return errorResponse(422, "This record has no AI recommendation; aiWasCorrect must be null.", "AI_RECOMMENDATION_NOT_RECORDED");
    }
    if (outcomeResult.kind === "IDEMPOTENCY_KEY_REUSED") {
      return errorResponse(409, "This outcome idempotency key was already used for a different outcome.", "IDEMPOTENCY_KEY_REUSED");
    }
    if (outcomeResult.kind === "ALREADY_RECORDED") {
      return errorResponse(409, "This decision already has an immutable recorded outcome.", "OUTCOME_ALREADY_RECORDED");
    }
    if (outcomeResult.kind === "IDEMPOTENT") {
      return NextResponse.json({ decision: outcomeResult.decision, idempotent: true });
    }
    if (outcomeResult.kind !== "RECORDED") {
      return errorResponse(503, "The decision outcome could not be confirmed.", "DECISION_OUTCOME_UNAVAILABLE");
    }

    void invalidateUserJudgmentStats(outcomeResult.ownerId).catch(() => null);

    return NextResponse.json({ decision: outcomeResult.decision, idempotent: false });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      try {
        const idempotentDecision = await prisma.decisionRecord.findUnique({
          where: { id },
          select: { id: true, outcomeRecordedAt: true, outcomeIdempotencyKey: true, outcomePayloadHash: true },
        });
        if (idempotentDecision?.outcomeRecordedAt && idempotentDecision.outcomeIdempotencyKey === parsed.data.outcomeIdempotencyKey) {
          if (idempotentDecision.outcomePayloadHash && idempotentDecision.outcomePayloadHash !== outcomePayloadHash) {
            return errorResponse(409, "This outcome idempotency key was already used for a different outcome.", "IDEMPOTENCY_KEY_REUSED");
          }
          return NextResponse.json({ decision: idempotentDecision, idempotent: true });
        }
      } catch {
        // Fall through to the storage-unavailable response below.
      }
    }
    console.error("[decision-accountability] outcome failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Decision accountability storage is unavailable.", "DECISION_STORAGE_UNAVAILABLE");
  }
}

/**
 * Completes the later human review for an already-recorded outcome without mutating that outcome.
 * Failure mode: a review cannot precede an outcome, be cleared, or overwrite a completed review.
 */
export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return errorResponse(401, "Authentication is required.", "UNAUTHORIZED");
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) return errorResponse(403, "Administrator access is required.", "FORBIDDEN");

  const { id } = await context.params;
  if (!/^[a-zA-Z0-9]{20,64}$/.test(id)) {
    return errorResponse(400, "A valid decision identifier is required.", "INVALID_DECISION_ID");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "A valid JSON review is required.", "INVALID_JSON");
  }

  const parsed = completeDecisionReviewSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(422, "A substantive review note is required.", "INVALID_DECISION_REVIEW");
  }

  try {
    const reviewResult = await prisma.$transaction(async (transaction) => {
      const decision = await transaction.decisionRecord.findUnique({
        where: { id },
        select: { id: true, type: true, outcomeRecordedAt: true, reviewed: true },
      });
      if (!decision) return { kind: "NOT_FOUND" as const };
      if (!decision.outcomeRecordedAt) return { kind: "OUTCOME_PENDING" as const };
      if (decision.reviewed) return { kind: "ALREADY_REVIEWED" as const };

      const completed = await transaction.decisionRecord.updateMany({
        where: { id, reviewed: false, outcomeRecordedAt: { not: null } },
        data: { reviewed: true, reviewNotes: parsed.data.reviewNotes },
      });
      if (completed.count === 0) return { kind: "ALREADY_REVIEWED" as const };

      await transaction.adminAuditLog.create({
        data: {
          adminId: session.user.id,
          action: "decision_record.review_completed",
          targetType: "decision_record",
          targetId: decision.id,
          after: JSON.stringify({ type: decision.type, reviewed: true }),
        },
      });
      return { kind: "REVIEWED" as const, decision: { id: decision.id, reviewed: true } };
    });

    if (reviewResult.kind === "NOT_FOUND") {
      return errorResponse(404, "Decision record not found.", "DECISION_NOT_FOUND");
    }
    if (reviewResult.kind === "OUTCOME_PENDING") {
      return errorResponse(409, "An observed outcome must be recorded before the decision can be reviewed.", "OUTCOME_PENDING");
    }
    if (reviewResult.kind === "ALREADY_REVIEWED") {
      return errorResponse(409, "This decision review is already complete and immutable.", "REVIEW_ALREADY_COMPLETED");
    }
    return NextResponse.json({ decision: reviewResult.decision });
  } catch (error) {
    console.error("[decision-accountability] review failed", error instanceof Error ? error.name : "unknown");
    return errorResponse(503, "Decision accountability storage is unavailable.", "DECISION_STORAGE_UNAVAILABLE");
  }
}
