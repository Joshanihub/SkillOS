/**
 * POST /api/studio/submit
 * Creates a Contribution record from a completed Studio session.
 * Links SkillRecording → Contribution → puts it in admin review queue.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

interface SubmitBody {
  sessionId:    string;
  skillName:    string;
  displayName:  string;
  components:   Record<string, string>;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: SubmitBody;
  try {
    body = await req.json() as SubmitBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { sessionId, skillName, displayName, components } = body;

  if (!sessionId || !skillName) {
    return NextResponse.json({ error: "sessionId and skillName are required" }, { status: 400 });
  }

  // Verify the recording belongs to this user
  const recording = await prisma.skillRecording.findUnique({ where: { id: sessionId } });
  if (!recording || recording.userId !== session.user.id) {
    return NextResponse.json({ error: "Recording not found" }, { status: 404 });
  }

  // Update recording status to pending_review + persist edited components as JSON in transcript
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

  // Create the Contribution record for admin review queue
  const contribution = await prisma.contribution.create({
    data: {
      userId:      session.user.id,
      type:        "studio_submission",
      status:      "pending",
      skillName,
      description: `Studio submission: ${displayName}. Recorded via Skill Studio guided interview. Awaiting admin review and SDS validation.`,
    },
  });

  // Audit log
  await prisma.adminAuditLog.create({
    data: {
      adminId:    session.user.id, // contributor — admin will update this on review
      action:     "contribution.submitted",
      targetType: "contribution",
      targetId:   contribution.id,
      after:      JSON.stringify({ skillName, status: "pending", type: "studio_submission" }),
    },
  });

  return NextResponse.json({
    success:        true,
    contributionId: contribution.id,
    recordingId:    sessionId,
    message:        `${displayName} submitted for review. An admin will review it shortly.`,
  });
}
