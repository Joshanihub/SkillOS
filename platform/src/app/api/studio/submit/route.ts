/**
 * POST /api/studio/submit
 * Creates a Contribution record from a completed Studio session.
 * Links SkillRecording → Contribution → puts it in admin review queue.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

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
      "A complete, valid 13-component SDS draft is required for review.",
      "VALIDATION_ERROR"
    );
  }
  const { sessionId, skillName, displayName, components } = parsedBody.data;

  // Verify the recording belongs to this user
  const recording = await prisma.skillRecording.findUnique({ where: { id: sessionId } });
  if (!recording || recording.userId !== session.user.id) {
    return errorResponse(404, "Recording not found", "NOT_FOUND");
  }

  // The submission remains a draft until the human review and validation gates pass.
  await prisma.skillRecording.update({
    where: { id: sessionId },
    data:  {
      title:      displayName,
      status:     "pending_review",
      publishedAt: null,
    },
  });

  // Create a SkillDraft with each component stored separately
  const existingDraft = await prisma.skillDraft.findUnique({ where: { recordingId: sessionId } });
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

  if (existingDraft) {
    await prisma.skillDraft.update({ where: { recordingId: sessionId }, data: draftData });
  } else {
    await prisma.skillDraft.create({ data: { recordingId: sessionId, ...draftData } });
  }

  // Re-submitting the same pending draft updates the existing review item instead
  // of creating duplicate work for reviewers.
  const contributionData = {
    skillName,
    description: `Studio submission: ${displayName}. Recorded via Skill Studio guided interview. Awaiting human review and SDS validation.`,
  };
  const existingContribution = await prisma.contribution.findFirst({
    where: {
      userId: session.user.id,
      type: "studio_submission",
      skillName,
      status: { in: ["pending", "changes_requested"] },
    },
    orderBy: { updatedAt: "desc" },
  });
  const contribution = existingContribution
    ? await prisma.contribution.update({
        where: { id: existingContribution.id },
        data: { ...contributionData, status: "pending" },
      })
    : await prisma.contribution.create({
        data: { userId: session.user.id, type: "studio_submission", status: "pending", ...contributionData },
      });

  const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  await prisma.adminAuditLog.create({
    data: {
      adminId: session.user.id,
      action: "contribution.submitted",
      targetType: "contribution",
      targetId: contribution.id,
      before: JSON.stringify(existingContribution ? { status: existingContribution.status } : null),
      after: JSON.stringify({ status: contribution.status, skillName, sessionId }),
      ipAddress: forwardedFor ?? req.headers.get("x-real-ip") ?? null,
    },
  });

  return NextResponse.json({
    success:        true,
    contributionId: contribution.id,
    recordingId:    sessionId,
    message:        `${displayName} submitted for review. An admin will review it shortly.`,
  });
}
