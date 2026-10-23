/**
 * POST /api/studio/submit
 * Creates a Contribution record from a completed Studio session.
 * Links SkillRecording → Contribution → puts it in admin review queue.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateStudioSdsComponents } from "@/lib/sds-submission-validation";

const componentValue = z.string().trim().min(1).max(40_000);
const submitDraftSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  skillName: z.string().trim().regex(/^[a-z][a-z0-9_]{1,62}$/),
  displayName: z.string().trim().min(2).max(160),
  components: z.object({
    metadata: componentValue,
    professional_identity: componentValue,
    knowledge_taxonomy: componentValue,
    capability_boundaries: componentValue,
    decision_engine: componentValue,
    constraint_matrix: componentValue,
    failure_modes: componentValue,
    quality_gates: componentValue,
    output_templates: componentValue,
    ethical_constraints: componentValue,
    safety_layer: componentValue,
    collaboration_contract: componentValue,
    validation_record: componentValue,
  }).strict(),
}).strict();

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function POST(req: NextRequest) {
  const authenticationAttempt = await auth()
    .then((session) => ({ status: "resolved" as const, session }))
    .catch(() => ({ status: "failed" as const }));
  if (authenticationAttempt.status === "failed") {
    return errorResponse(503, "Authentication service is unavailable. Retry the submission.", "AUTH_UNAVAILABLE");
  }
  const session = authenticationAttempt.session;
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  const userId = session.user.id;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return errorResponse(400, "Invalid JSON body", "INVALID_JSON");
  }

  const parsedBody = submitDraftSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return errorResponse(
      422,
      "All 13 component fields are required before a draft can be submitted for review.",
      "VALIDATION_ERROR"
    );
  }
  const { sessionId, skillName, displayName, components } = parsedBody.data;
  const sdsReport = validateStudioSdsComponents(components);
  if (!sdsReport.valid) {
    return NextResponse.json({
      error: "Each of the 13 draft components must contain substantive text, not an empty or placeholder value.",
      code: "SDS_DRAFT_INCOMPLETE",
      validationReport: sdsReport,
    }, { status: 422 });
  }

  // Verify ownership before touching any of the linked draft/review records.
  const recording = await prisma.skillRecording.findUnique({ where: { id: sessionId } });
  if (!recording || recording.userId !== session.user.id) {
    return errorResponse(404, "Recording not found", "NOT_FOUND");
  }

  // The recording, draft, contribution, and audit event commit together. A
  // partial write must not leave a recording marked pending without a review item.
  const draftData = {
    component1:  components.metadata              ?? null,
    component2:  components.professional_identity ?? null,
    component3:  components.knowledge_taxonomy    ?? null,
    component4:  components.capability_boundaries ?? null,
    component5:  components.decision_engine       ?? null,
    component6:  components.constraint_matrix     ?? null,
    component7:  components.failure_modes         ?? null,
    component8:  components.quality_gates         ?? null,
    component9:  components.output_templates      ?? null,
    component10: components.ethical_constraints   ?? null,
    component11: components.safety_layer          ?? null,
    component12: components.collaboration_contract ?? null,
    component13: components.validation_record     ?? null,
  };

  const contributionData = {
    skillName,
    description: `Studio submission: ${displayName}. Recorded via Skill Studio guided interview. Awaiting human review and SDS validation.`,
  };
  let contribution: Awaited<ReturnType<typeof prisma.contribution.create>> | null = null;
  try {
    contribution = await prisma.$transaction(async (transaction) => {
    const recordingUpdate = await transaction.skillRecording.updateMany({
      where: { id: sessionId, userId },
      data: { title: displayName, status: "pending_review", publishedAt: null },
    });
    if (recordingUpdate.count !== 1) return null;

    const existingDraft = await transaction.skillDraft.findUnique({ where: { recordingId: sessionId } });
    if (existingDraft) {
      await transaction.skillDraft.update({ where: { recordingId: sessionId }, data: draftData });
    } else {
      await transaction.skillDraft.create({ data: { recordingId: sessionId, ...draftData } });
    }

    // Re-submitting the same pending draft updates the existing review item.
    const existingContribution = await transaction.contribution.findFirst({
      where: {
        userId,
        type: "studio_submission",
        skillName,
        status: { in: ["pending", "changes_requested"] },
      },
      orderBy: { updatedAt: "desc" },
    });
    const savedContribution = existingContribution
      ? await transaction.contribution.update({
          where: { id: existingContribution.id },
          data: { ...contributionData, status: "pending" },
        })
      : await transaction.contribution.create({
          data: { userId, type: "studio_submission", status: "pending", ...contributionData },
        });

    await transaction.adminAuditLog.create({
      data: {
        adminId: userId,
        action: "contribution.submitted",
        targetType: "contribution",
        targetId: savedContribution.id,
        before: JSON.stringify(existingContribution ? { status: existingContribution.status } : null),
        after: JSON.stringify({ status: savedContribution.status, skillName, sessionId }),
        // Request forwarding headers are not trusted as an audit-grade client IP.
        ipAddress: null,
      },
    });

      return savedContribution;
    });
  } catch (error) {
    console.error("[api/studio/submit] atomic save failed", {
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return errorResponse(503, "The draft could not be saved. No successful submission was recorded; retry shortly.", "SUBMISSION_UNAVAILABLE");
  }

  if (!contribution) return errorResponse(404, "Recording not found", "NOT_FOUND");

  return NextResponse.json({
    success:        true,
    contributionId: contribution.id,
    recordingId:    sessionId,
    status: "pending_review",
    validationReport: {
      ...sdsReport,
      validationLevel: "substantive_structure_only",
      publicationApproved: false,
    },
    message: `${displayName} draft passed the non-placeholder presence check and is pending human SDS and security review. It is not published or approved.`,
  });
}
