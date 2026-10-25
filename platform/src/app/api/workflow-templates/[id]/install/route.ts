import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { checkWorkflowSkillActivation } from "@/lib/workflow-skill-activation";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

// POST /api/workflow-templates/[id]/install
// Creates a Workflow for the authenticated user pre-filled from the template.
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { id } = await params;

  const template = await prisma.workflowTemplate.findUnique({ where: { id } });
  if (!template || template.archived) {
    return errorResponse(404, "Template not found", "NOT_FOUND");
  }

  let skills: unknown;
  try {
    skills = JSON.parse(template.skills) as unknown;
  } catch {
    return errorResponse(409, "The workflow template has an invalid skill definition and cannot be installed.", "INVALID_TEMPLATE_DEFINITION");
  }
  if (!Array.isArray(skills) || skills.length === 0 || !skills.every((skill): skill is string => typeof skill === "string")) {
    return errorResponse(409, "The workflow template has an invalid skill definition and cannot be installed.", "INVALID_TEMPLATE_DEFINITION");
  }
  const skillActivation = await checkWorkflowSkillActivation(skills);
  if (!skillActivation.allowed) {
    return errorResponse(skillActivation.status, skillActivation.message, skillActivation.code);
  }

  const workflow = await prisma.workflow.create({
    data: {
      userId: session.user.id,
      name: template.name,
      description: template.description,
      status: "draft",
      triggerType: template.triggerType,
      definition: JSON.stringify({
        trigger: template.triggerType,
        skills,
        outcome: template.outcome,
        templateId: template.id,
      }),
      requiresApproval: true,
    },
  });

  return NextResponse.json({ workflowId: workflow.id }, { status: 201 });
}
