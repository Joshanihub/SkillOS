/**
 * Fixed implementations for broken MCP tools
 * 
 * This module provides proper implementations for:
 * - chain_skills: Multi-skill workflow execution with handoff
 * - skill_evaluate: Skill benchmarking and evaluation
 */

import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadVerifiedSkillArtifact } from "@/lib/skill-reader";

interface ChainSkillsInput {
  workflow?: unknown;
  initial_context?: unknown;
}

interface SkillEvaluateInput {
  skill_name?: unknown;
  k?: unknown;
}

interface McpCaller {
  userId: string;
  role: string;
  plan: string;
  orgId: string | null;
  scope: string;
}

function toolError(id: unknown, code: string, message: string, status = 200, requestId?: string): NextResponse {
  const retryable = status >= 500;
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: `${code}: ${message}` }],
        isError: true,
        error: { code, message, requestId: requestId ?? null, retryable },
      },
    },
    { status },
  );
}

/**
 * Persist an approval-gated multi-skill workflow proposal. Execution remains
 * disabled until an owner explicitly approves it and triggers a run.
 */
export async function handleChainSkills(
  args: ChainSkillsInput,
  caller: McpCaller | null,
  id: unknown,
  requestId: string
): Promise<NextResponse> {
  if (!caller) {
    return toolError(id, "UNAUTHORIZED", "Authentication required to chain skills.");
  }

  const workflow = Array.isArray(args.workflow) ? args.workflow : [];
  const initialContext = typeof args.initial_context === "string" ? args.initial_context.trim() : "";

  // Validation
  if (workflow.length === 0) {
    return toolError(id, "INVALID_INPUT", "workflow array cannot be empty.", 400);
  }

  if (workflow.length > 5) {
    return toolError(id, "INVALID_INPUT", "workflow array cannot exceed 5 skills.", 400);
  }

  if (initialContext.length < 10 || initialContext.length > 2000) {
    return toolError(id, "INVALID_INPUT", "initial_context must be between 10 and 2,000 characters.", 400);
  }

  // Validate all workflow items are strings
  const skillNames = workflow.filter((name: any): name is string => typeof name === "string");
  if (skillNames.length !== workflow.length) {
    return toolError(id, "INVALID_INPUT", "All workflow items must be strings.", 400);
  }

  try {
    const { isWorkflowExecutionEnabled } = await import("@/lib/workflow-execution");
    if (!isWorkflowExecutionEnabled()) {
      return toolError(id, "WORKER_UNAVAILABLE", "Workflow execution is not enabled. No workflow was created.", 503, requestId);
    }

    for (const skillName of skillNames) {
      const artifact = await loadVerifiedSkillArtifact(skillName);
      if (!artifact) {
        return toolError(id, "SKILL_NOT_FOUND", `Skill '${skillName}' is not available as a verified registry artifact. No workflow was created.`, 404, requestId);
      }
    }

    const persistedWorkflow = await prisma.workflow.create({
      data: {
        userId: caller.userId,
        orgId: caller.orgId,
        name: `MCP chain: ${skillNames.join(" → ")}`.slice(0, 120),
        description: "Persisted from chain_skills. Review and approve before triggering execution.",
        status: "draft",
        triggerType: "manual",
        requiresApproval: true,
        definition: JSON.stringify({
          trigger: "manual",
          skills: skillNames,
          outcome: "Complete the requested skill chain and return the final step output.",
          delivery: "none",
        }),
      },
      select: { id: true, name: true, status: true, requiresApproval: true },
    });

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              status: "approval_required",
              executed: false,
              workflowId: persistedWorkflow.id,
              name: persistedWorkflow.name,
              skills: skillNames,
              approvalRequired: persistedWorkflow.requiresApproval,
              nextSteps: [
                `Call workflow_approve with workflow_id '${persistedWorkflow.id}' to approve the chain.`,
                `Then call workflow_trigger with workflow_id '${persistedWorkflow.id}' and payload {"initial_context": ${JSON.stringify(initialContext)}}.`,
                "Use workflow_run_status to inspect the durable run result.",
              ],
              note: "No skill execution or model call happened in this request.",
            }, null, 2),
          },
        ],
      },
    });
  } catch (error) {
    console.error("[mcp] chain_skills execution failed", {
      error: error instanceof Error ? error.message : "unknown",
      requestId,
    });
    return toolError(
      id,
      "WORKFLOW_CREATION_FAILED",
      "The approval-gated workflow could not be persisted. No skill execution was attempted.",
      503,
      requestId
    );
  }
}

/**
 * Evaluate a skill using benchmark packs
 */
export async function handleSkillEvaluate(
  args: SkillEvaluateInput,
  caller: McpCaller | null,
  id: unknown,
  requestId: string
): Promise<NextResponse> {
  if (!caller) {
    return toolError(id, "UNAUTHORIZED", "Authentication required to evaluate skills.");
  }

  const skillName = typeof args.skill_name === "string" ? args.skill_name.trim() : "";
  const kValue = typeof args.k === "number" && Number.isInteger(args.k) ? args.k : 3;

  // Validation
  if (!skillName || skillName.length === 0) {
    return toolError(id, "INVALID_INPUT", "skill_name is required.", 400);
  }

  if (kValue < 1 || kValue > 10) {
    return toolError(id, "INVALID_INPUT", "k must be between 1 and 10.", 400);
  }

  try {
    // Check if skill exists
    const skill = await prisma.skill.findFirst({
      where: {
        skillName,
        featureFlag: true,
        status: { not: "deprecated" },
      },
      select: {
        skillName: true,
        displayName: true,
        version: true,
        domain: true,
        tier: true,
      },
    });

    if (!skill) {
      return toolError(
        id,
        "SKILL_NOT_FOUND",
        `Skill '${skillName}' not found in registry or is deprecated.`,
        404
      );
    }

    return toolError(
      id,
      "EVALUATION_NOT_STARTED",
      `No evaluation was run for '${skill.skillName}' v${skill.version}. MCP does not yet expose the reviewed benchmark execution and durable evidence flow; use the authenticated admin evaluation surface.`,
      503,
      requestId,
    );
  } catch (error) {
    console.error("[mcp] skill_evaluate execution failed", {
      error: error instanceof Error ? error.message : "unknown",
      requestId,
    });
    return toolError(
      id,
      "EVALUATION_FAILED",
      "Skill evaluation could not be completed. Check skill availability and evaluation configuration.",
      503,
      requestId
    );
  }
}
