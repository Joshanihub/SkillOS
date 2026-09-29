import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import { WorkflowBuilder } from "./WorkflowBuilder";

export const metadata: Metadata = { title: "Workflow Studio — SkillOS Labs Inc", description: "Compose reliable agentic workflows from triggers, skills, and verified outcomes." };

type WorkflowWithRunCount = {
  id: string;
  name: string;
  status: string;
  triggerType: string;
  updatedAt: Date;
  _count: { runs: number };
};

export default async function WorkflowsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/workflows");
  let workflows: WorkflowWithRunCount[] | null = null;
  try {
    workflows = await prisma.workflow.findMany({
      where: { userId: session.user.id, status: { not: "archived" } },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { runs: true } } },
    });
  } catch {
    console.error("[SkillOS Labs Inc Workflows] Workflow storage is unavailable.\n");
  }
  const initialWorkflows = (workflows ?? []).map((workflow) => ({ id: workflow.id, name: workflow.name, status: workflow.status, triggerType: workflow.triggerType, updatedAt: workflow.updatedAt.toISOString(), runCount: workflow._count.runs }));
  return <div className="page-body workflow-page"><div className="container section"><WorkflowBuilder initialWorkflows={initialWorkflows} dataAvailable={workflows !== null} /></div></div>;
}
