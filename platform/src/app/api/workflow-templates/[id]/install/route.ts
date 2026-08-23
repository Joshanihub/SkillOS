import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

// POST /api/workflow-templates/[id]/install
// Creates a Workflow for the authenticated user pre-filled from the template.
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const template = await prisma.workflowTemplate.findUnique({ where: { id } });
  if (!template || template.archived) {
    return NextResponse.json({ error: "Template not found" }, { status: 404 });
  }

  const skills = JSON.parse(template.skills) as string[];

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