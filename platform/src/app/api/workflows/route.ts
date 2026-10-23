import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { verifyGitHubRepositoryAccess } from "@/lib/github-repository-access";
import { normalizeGitHubRepositoryFullName } from "@/lib/github-workflow-event";

const MAX_WORKFLOW_STEP_COUNT = 10;

const WorkflowSchema = z.object({
  name: z.string().trim().min(3, "Name must be at least 3 characters").max(96),
  description: z.string().trim().max(500).optional(),
  triggerType: z.enum([
    "manual",
    "github_issue",
    "pull_request",
    "research_request",
    "webhook",
    "scheduled_cron",
    "custom_event",
  ]),
  skillName: z.string().trim().min(2, "Skill name must be at least 2 characters").max(128),
  outcome: z.string().trim().min(3, "Outcome must be at least 3 characters").max(500),
  delivery: z.string().default("none"),
  requiresApproval: z.boolean().default(true),
  steps: z.array(z.string().trim().min(2).max(128)).max(MAX_WORKFLOW_STEP_COUNT).optional(),
  githubRepository: z.string().trim().max(200).optional(),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  try {
    const workflows = await prisma.workflow.findMany({
      where: { userId: session.user.id, status: { not: "archived" } },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { runs: true } } },
    });
    return NextResponse.json({ workflows });
  } catch {
    return errorResponse(503, "Workflow storage is temporarily unavailable", "STORAGE_UNAVAILABLE");
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const body = await req.json().catch(() => null);
  const parsed = WorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      400,
      parsed.error.issues[0]?.message ?? "Invalid workflow",
      "VALIDATION_ERROR"
    );
  }

  const data = parsed.data;
  const isGitHubTrigger = data.triggerType === "github_issue" || data.triggerType === "pull_request";
  let githubRepository: string | null = null;
  if (isGitHubTrigger) {
    githubRepository = normalizeGitHubRepositoryFullName(data.githubRepository);
    if (!githubRepository) {
      return errorResponse(400, "GitHub issue and pull request workflows require a repository in owner/repo format.", "GITHUB_REPOSITORY_REQUIRED");
    }
    const access = await verifyGitHubRepositoryAccess(session.user.id, githubRepository);
    if (access.state === "credential_missing") {
      return errorResponse(409, "Connect and test your GitHub account before creating this workflow.", "GITHUB_CONNECTOR_REQUIRED");
    }
    if (access.state === "denied") {
      return errorResponse(403, "The connected GitHub account cannot read that repository.", "GITHUB_REPOSITORY_ACCESS_DENIED");
    }
    if (access.state === "provider_unavailable") {
      return errorResponse(503, "GitHub repository access could not be verified. Retry after GitHub or connector storage recovers.", "GITHUB_VERIFICATION_UNAVAILABLE");
    }
  } else if (data.githubRepository !== undefined) {
    return errorResponse(400, "githubRepository is only valid for GitHub issue and pull request triggers.", "GITHUB_REPOSITORY_NOT_APPLICABLE");
  }

  const skillSequence = data.steps?.length ? data.steps : [data.skillName];
  if (skillSequence[0] !== data.skillName) {
    return errorResponse(422, "skillName must match the first workflow step.", "WORKFLOW_STEP_MISMATCH");
  }

  const verifiedArtifacts = await Promise.all(skillSequence.map((skillName) => loadVerifiedSkillArtifact(skillName).catch(() => null)));
  if (verifiedArtifacts.some((artifact, index) => !artifact || artifact.skill.status === "draft" || artifact.skill.status === "deprecated")) {
    return errorResponse(422, "Every workflow step must reference an active skill with a verified registry artifact.", "WORKFLOW_STEP_NOT_EXECUTABLE");
  }

  try {
    const workflow = await prisma.workflow.create({
      data: {
        userId: session.user.id,
        orgId: session.user.orgId ?? undefined,
        name: data.name,
        description: data.description || undefined,
        status: "draft",
        triggerType: data.triggerType,
        githubRepository,
        requiresApproval: data.requiresApproval,
        definition: JSON.stringify({
          trigger: data.triggerType,
          skills: skillSequence,
          skillName: data.skillName,
          outcome: data.outcome,
          delivery: data.delivery,
          steps: data.steps ?? [],
        }),
      },
    });
    return NextResponse.json({ workflow }, { status: 201 });
  } catch {
    return errorResponse(503, "Workflow storage is temporarily unavailable", "STORAGE_UNAVAILABLE");
  }
}
