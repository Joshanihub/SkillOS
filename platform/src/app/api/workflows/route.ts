import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const WorkflowSchema = z.object({
  name: z.string().trim().min(3).max(96),
  description: z.string().trim().max(500).optional(),
  triggerType: z.enum(["manual", "github_issue", "pull_request", "research_request"]),
  skillName: z.string().trim().min(2).max(128),
  outcome: z.string().trim().min(3).max(500),
  delivery: z.literal("none").default("none"),
  requiresApproval: z.literal(true).default(true),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const workflows = await prisma.workflow.findMany({
      where: { userId: session.user.id, status: { not: "archived" } },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { runs: true } } },
    });
    return NextResponse.json({ workflows });
  } catch {
    return NextResponse.json({ error: "Workflow storage is temporarily unavailable" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = WorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid workflow" }, { status: 400 });
  }

  const data = parsed.data;
  try {
    const workflow = await prisma.workflow.create({
      data: {
        userId: session.user.id,
        orgId: session.user.orgId ?? undefined,
        name: data.name,
        description: data.description || undefined,
        status: "draft",
        triggerType: data.triggerType,
        requiresApproval: data.requiresApproval,
        definition: JSON.stringify({ trigger: data.triggerType, skills: [data.skillName], outcome: data.outcome, delivery: data.delivery }),
      },
    });
    return NextResponse.json({ workflow }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Workflow storage is temporarily unavailable" }, { status: 503 });
  }
}
