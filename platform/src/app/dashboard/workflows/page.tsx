import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import type { WorkflowSkillOption } from "@/lib/workflow-template-skills";

export const dynamic = "force-dynamic";
import { WorkflowBuilder } from "./WorkflowBuilder";

export const metadata: Metadata = { title: "Workflow Studio — SkillOS Labs Inc", description: "Configure skill-based workflows, approval requirements, and persisted run records. Run results still require human review." };

type WorkflowWithRunCount = {
  id: string;
  name: string;
  status: string;
  triggerType: string;
  githubRepository: string | null;
  requiresApproval: boolean;
  updatedAt: Date;
  _count: { runs: number };
  runs: Array<{ id: string; status: string }>;
};

export default async function WorkflowsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/workflows");
  let workflows: WorkflowWithRunCount[] | null = null;
  let availableSkills: WorkflowSkillOption[] | null = null;
  const [workflowQuery, skillQuery] = await Promise.allSettled([
    prisma.workflow.findMany({
      where: { userId: session.user.id, status: { not: "archived" } },
      orderBy: { updatedAt: "desc" },
      include: {
        _count: { select: { runs: true } },
        runs: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true } },
      },
    }),
    getAllSkills(),
  ]);
  if (workflowQuery.status === "fulfilled") {
    workflows = workflowQuery.value;
  } else {
    console.error("[SkillOS Labs Inc Workflows] Workflow storage is unavailable.\n");
  }
  if (skillQuery.status === "fulfilled") {
    availableSkills = skillQuery.value.map((skill) => ({
      skillName: skill.skillName,
      displayName: skill.displayName,
      tier: skill.tier,
      domain: skill.domain,
    }));
  } else {
    console.error("[SkillOS Labs Inc Workflows] Skill catalog is unavailable.\n");
  }
  const initialWorkflows = (workflows ?? []).map((workflow) => ({
    id: workflow.id,
    name: workflow.name,
    status: workflow.status,
    triggerType: workflow.triggerType,
    githubRepository: workflow.githubRepository,
    requiresApproval: workflow.requiresApproval,
    updatedAt: workflow.updatedAt.toISOString(),
    runCount: workflow._count.runs,
    lastRunId: workflow.runs[0]?.id,
    lastRunStatus: workflow.runs[0]?.status,
  }));
  return <div className="page-body workflow-page"><div className="container section"><WorkflowBuilder initialWorkflows={initialWorkflows} dataAvailable={workflows !== null} availableSkills={availableSkills} /></div></div>;
}
