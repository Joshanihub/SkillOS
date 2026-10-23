import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revokeWorkflowApproval } from "@/lib/workflow-approval";
import { cancelWorkflowRunsBeforePause } from "@/lib/workflow-lifecycle";
import { verifyGitHubRepositoryAccess } from "@/lib/github-repository-access";
import { normalizeGitHubRepositoryFullName } from "@/lib/github-workflow-event";
import { loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { MAX_WORKFLOW_GRAPH_STAGES, normalizeWorkflowGraph, WorkflowGraphValidationError, type WorkflowGraphStageInput } from "@/lib/workflow-graph";

const MAX_WORKFLOW_STAGES = MAX_WORKFLOW_GRAPH_STAGES;

const UpdateWorkflowSchema = z.object({
  name: z.string().trim().min(3).max(96).optional(),
  description: z.string().trim().max(500).optional(),
  status: z.enum(["draft", "ready", "active", "paused", "archived"]).optional(),
  triggerType: z.enum([
    "manual",
    "github_issue",
    "pull_request",
    "research_request",
    "webhook",
    "scheduled_cron",
    "custom_event",
  ]).optional(),
  skillName: z.string().trim().min(2).max(128).optional(),
  outcome: z.string().trim().min(3).max(500).optional(),
  topology: z.enum(["linear", "concurrent", "dag", "conditional"]).optional(),
  stages: z.array(z.object({
    id: z.string().trim().min(1).max(40).optional(),
    skillName: z.string().trim().min(2).max(128),
    purpose: z.string().trim().min(1).max(500),
    dependsOn: z.array(z.string().trim().min(1).max(40)).max(MAX_WORKFLOW_STAGES).optional(),
    dependencyPolicy: z.enum(["all", "any"]).optional(),
    condition: z.object({
      path: z.string().trim().min(1).max(256),
      operator: z.enum(["equals", "not_equals"]),
      value: z.string().min(1).max(256),
    }).optional(),
  })).min(1).max(MAX_WORKFLOW_STAGES).optional(),
  requiresApproval: z.boolean().optional(),
  githubRepository: z.string().trim().max(200).optional(),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { workflowId } = await params;
  try {
    const workflow = await prisma.workflow.findFirst({
      where: { id: workflowId, userId: session.user.id },
      include: {
        runs: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        _count: { select: { runs: true } },
      },
    });

    if (!workflow) {
      return errorResponse(404, "Workflow not found", "NOT_FOUND");
    }

    return NextResponse.json({ workflow });
  } catch (error) {
    console.error("[workflows] Error fetching workflow:", error);
    return errorResponse(500, "Failed to fetch workflow", "SERVER_ERROR");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { workflowId } = await params;
  const body = await req.json().catch(() => null);
  const parsed = UpdateWorkflowSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      400,
      parsed.error.issues[0]?.message ?? "Invalid workflow update payload",
      "VALIDATION_ERROR"
    );
  }

  const data = parsed.data;
  if ((data.stages === undefined) !== (data.topology === undefined)) {
    return errorResponse(400, "Stages and topology must be supplied together.", "WORKFLOW_GRAPH_REQUIRED");
  }

  try {
    // Merge executable workflow fields against the last read revision.
    const existing = await prisma.workflow.findFirst({
      where: { id: workflowId, userId: session.user.id },
      select: { id: true, definition: true, triggerType: true, githubRepository: true, requiresApproval: true, status: true },
    });

    if (!existing) {
      return errorResponse(404, "Workflow not found", "NOT_FOUND");
    }

    const nextTriggerType = data.triggerType ?? existing.triggerType;
    const isGitHubTrigger = nextTriggerType === "github_issue" || nextTriggerType === "pull_request";
    let githubRepository: string | null = null;
    if (isGitHubTrigger) {
      githubRepository = normalizeGitHubRepositoryFullName(data.githubRepository ?? existing.githubRepository);
      if (!githubRepository) {
        return errorResponse(400, "GitHub issue and pull request workflows require a repository in owner/repo format.", "GITHUB_REPOSITORY_REQUIRED");
      }
      if (githubRepository !== existing.githubRepository || nextTriggerType !== existing.triggerType) {
        const access = await verifyGitHubRepositoryAccess(session.user.id, githubRepository);
        if (access.state === "credential_missing") {
          return errorResponse(409, "Connect and test your GitHub account before binding this workflow.", "GITHUB_CONNECTOR_REQUIRED");
        }
        if (access.state === "denied") {
          return errorResponse(403, "The connected GitHub account cannot read that repository.", "GITHUB_REPOSITORY_ACCESS_DENIED");
        }
        if (access.state === "provider_unavailable") {
          return errorResponse(503, "GitHub repository access could not be verified. Retry after GitHub or connector storage recovers.", "GITHUB_VERIFICATION_UNAVAILABLE");
        }
      }
    } else if (data.githubRepository !== undefined) {
      return errorResponse(400, "githubRepository is only valid for GitHub issue and pull request triggers.", "GITHUB_REPOSITORY_NOT_APPLICABLE");
    }

    // Merge the executable graph and legacy fields in one definition revision.
    let definition = existing.definition;
    const hasExecutionEdit = data.skillName !== undefined || data.outcome !== undefined || data.triggerType !== undefined || data.stages !== undefined;
    if (hasExecutionEdit) {
      try {
        const parsedDef: Record<string, unknown> = JSON.parse(existing.definition);
        if (data.stages !== undefined && data.topology !== undefined) {
          const graph = normalizeWorkflowGraph(data.stages as WorkflowGraphStageInput[], data.topology);
          if (data.skillName !== undefined && data.skillName !== graph.stages[0].skillName) {
            return errorResponse(422, "skillName must match the first workflow stage.", "WORKFLOW_STEP_MISMATCH");
          }
          const executableSkillNames = [...new Set(graph.stages.map((stage) => stage.skillName))];
          const artifacts = await Promise.all(executableSkillNames.map((skillName) => loadVerifiedSkillArtifact(skillName).catch(() => null)));
          if (artifacts.some((artifact) => !artifact || artifact.skill.status === "draft" || artifact.skill.status === "deprecated")) {
            return errorResponse(422, "Every workflow stage must reference an active skill with a verified registry artifact.", "WORKFLOW_STEP_NOT_EXECUTABLE");
          }
          const skillSequence = graph.stages.map((stage) => stage.skillName);
          parsedDef.topology = graph.topology;
          parsedDef.stages = graph.stages;
          parsedDef.skills = skillSequence;
          parsedDef.steps = skillSequence;
          parsedDef.skillName = skillSequence[0];
        } else if (data.skillName !== undefined) {
          const topology = parsedDef.topology;
          const existingStages = parsedDef.stages;
          if (Array.isArray(existingStages) && (topology === "linear" || topology === "concurrent" || topology === "dag" || topology === "conditional")) {
            const updatedStages = existingStages.map((stage, index) => {
              if (!stage || typeof stage !== "object" || Array.isArray(stage)) return stage;
              return index === 0 ? { ...stage, skillName: data.skillName } : stage;
            });
            const graph = normalizeWorkflowGraph(updatedStages as WorkflowGraphStageInput[], topology);
            const artifact = await loadVerifiedSkillArtifact(data.skillName).catch(() => null);
            if (!artifact || artifact.skill.status === "draft" || artifact.skill.status === "deprecated") {
              return errorResponse(422, "The workflow stage must reference an active skill with a verified registry artifact.", "WORKFLOW_STEP_NOT_EXECUTABLE");
            }
            parsedDef.topology = graph.topology;
            parsedDef.stages = graph.stages;
            parsedDef.skills = graph.stages.map((stage) => stage.skillName);
            parsedDef.steps = parsedDef.skills;
            parsedDef.skillName = data.skillName;
          } else {
          const priorSkills = Array.isArray(parsedDef.skills)
            ? parsedDef.skills.filter((skill): skill is string => typeof skill === "string")
            : Array.isArray(parsedDef.steps)
              ? parsedDef.steps.filter((skill): skill is string => typeof skill === "string")
              : [];
          const nextSkills = [data.skillName, ...priorSkills.filter((skill) => skill !== data.skillName)];
          const artifact = await loadVerifiedSkillArtifact(data.skillName).catch(() => null);
          if (!artifact || artifact.skill.status === "draft" || artifact.skill.status === "deprecated") {
            return errorResponse(422, "The workflow step must reference an active skill with a verified registry artifact.", "WORKFLOW_STEP_NOT_EXECUTABLE");
          }
          parsedDef.skills = nextSkills;
          parsedDef.skillName = data.skillName;
          if (Array.isArray(parsedDef.steps)) parsedDef.steps = nextSkills;
          }
        }
        if (data.outcome !== undefined) parsedDef.outcome = data.outcome;
        if (data.triggerType !== undefined) parsedDef.trigger = data.triggerType;
        definition = JSON.stringify(parsedDef);
      } catch (error) {
        if (error instanceof WorkflowGraphValidationError) {
          return errorResponse(400, error.message, "INVALID_WORKFLOW_GRAPH");
        }
        return errorResponse(409, "Workflow definition is invalid JSON and cannot be edited. Repair it before changing execution settings.", "INVALID_WORKFLOW_DEFINITION");
      }
    }
    const executionChanged = definition !== existing.definition ||
      (data.triggerType !== undefined && data.triggerType !== existing.triggerType) ||
      (data.requiresApproval !== undefined && data.requiresApproval !== existing.requiresApproval) ||
      githubRepository !== existing.githubRepository;
    if (executionChanged) {
      definition = revokeWorkflowApproval(definition);
    }

    const nextStatus = data.status ?? existing.status;
    const shouldCancelPendingRuns = executionChanged || nextStatus !== "ready";
    const result = await prisma.$transaction(async (transaction) => {
      // Compare every executable/state field read above so concurrent edits do
      // not silently keep an approval that belongs to a prior revision.
      const updated = await transaction.workflow.updateMany({
        where: {
          id: workflowId,
          userId: session.user.id,
          definition: existing.definition,
          triggerType: existing.triggerType,
          githubRepository: existing.githubRepository,
          requiresApproval: existing.requiresApproval,
          status: existing.status,
        },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.status ? { status: data.status } : {}),
          ...(data.triggerType ? { triggerType: data.triggerType } : {}),
          githubRepository,
          ...(data.requiresApproval !== undefined ? { requiresApproval: data.requiresApproval } : {}),
          definition,
        },
      });

      if (updated.count !== 1) return null;
      const cancellation = shouldCancelPendingRuns
        ? await cancelWorkflowRunsBeforePause(
          transaction,
          workflowId,
          executionChanged
            ? "Workflow definition changed; this run was cancelled and must be reviewed again."
            : `Workflow status changed to ${nextStatus}; this run was cancelled.`,
        )
        : null;
      const refreshed = await transaction.workflow.findUnique({ where: { id: workflowId } });
      return refreshed ? { workflow: refreshed, cancellation } : null;
    });

    if (!result) {
      return errorResponse(409, "Workflow changed while this update was being prepared. Refresh and try again.", "WORKFLOW_CHANGED");
    }
    return NextResponse.json({ workflow: result.workflow, cancelledRuns: result.cancellation?.cancelledCount ?? 0, finalizingRuns: result.cancellation?.alreadyFinalizingCount ?? 0 });
  } catch (error) {
    console.error("[workflows] Error updating workflow:", error);
    return errorResponse(500, "Failed to update workflow", "SERVER_ERROR");
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { workflowId } = await params;

  try {
    const archived = await prisma.$transaction(async (transaction) => {
      const finalizingRuns = await transaction.workflowRun.count({
        where: { workflowId, status: "finalizing" },
      });
      if (finalizingRuns > 0) return { state: "finalizing" as const, cancelledRuns: 0 };

      const changed = await transaction.workflow.updateMany({
        where: { id: workflowId, userId: session.user.id, status: { not: "archived" } },
        data: { status: "archived" },
      });
      if (changed.count !== 1) return { state: "missing" as const, cancelledRuns: 0 };

      const cancellation = await cancelWorkflowRunsBeforePause(
        transaction,
        workflowId,
        "Workflow was archived. This run was cancelled before completion.",
      );
      if (cancellation.alreadyFinalizingCount > 0) {
        throw new Error("WORKFLOW_FINALIZATION_IN_PROGRESS");
      }
      return { state: "archived" as const, cancelledRuns: cancellation.cancelledCount };
    });

    if (archived.state === "missing") {
      return errorResponse(404, "Workflow not found", "NOT_FOUND");
    }
    if (archived.state === "finalizing") {
      return errorResponse(409, "This workflow has a delivery finalizing. Wait for it to finish before archiving.", "WORKFLOW_FINALIZATION_IN_PROGRESS");
    }

    return NextResponse.json({ success: true, id: workflowId, cancelledRuns: archived.cancelledRuns });
  } catch (error) {
    if (error instanceof Error && error.message === "WORKFLOW_FINALIZATION_IN_PROGRESS") {
      return errorResponse(409, "This workflow started finalization while archiving. Wait for it to finish before retrying.", "WORKFLOW_FINALIZATION_IN_PROGRESS");
    }
    console.error("[workflows] Error archiving workflow:", error);
    return errorResponse(500, "Failed to archive workflow", "SERVER_ERROR");
  }
}
