import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

// GET /api/workflow-templates — returns all non-archived templates
export async function GET() {
  const templates = await prisma.workflowTemplate.findMany({
    where: { archived: false },
    orderBy: [{ featured: "desc" }, { createdAt: "asc" }],
  });
  return NextResponse.json(
    templates.map((t) => ({ ...t, skills: JSON.parse(t.skills) as string[] }))
  );
}

// POST /api/workflow-templates — admin-only: create a new template
export async function POST(request: Request) {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return errorResponse(403, "Forbidden", "FORBIDDEN");
  }
  const body = (await request.json()) as {
    name: string; description: string; emoji?: string;
    triggerType: string; skills: string[]; outcome: string;
    vertical?: string; tier?: string; featured?: boolean;
  };
  const template = await prisma.workflowTemplate.create({
    data: {
      name: body.name,
      description: body.description,
      // This legacy field is retained for database compatibility. Rendered
      // template icons are selected by the marketplace design system.
      emoji: body.emoji ?? "workflow",
      triggerType: body.triggerType,
      skills: JSON.stringify(body.skills),
      outcome: body.outcome,
      vertical: body.vertical ?? null,
      tier: body.tier ?? "starter",
      featured: body.featured ?? false,
    },
  });
  return NextResponse.json({ ...template, skills: body.skills }, { status: 201 });
}
