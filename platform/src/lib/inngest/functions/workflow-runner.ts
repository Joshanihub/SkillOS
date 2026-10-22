/**
 * platform/src/lib/inngest/functions/workflow-runner.ts
 *
 * BQ-01 & BQ-04: Inngest function that executes queued SkillOS Labs Inc workflows asynchronously
 * across granular, durable serverless steps (step.run("step-[skillName]-[index]")).
 * If a multi-skill workflow fails at step N, earlier steps are memoized and never re-executed on retry.
 */

import { inngest } from "../client";
import {
  initializeWorkflowRun,
  executeWorkflowSkillStep,
  finalizeWorkflowExecution,
} from "@/lib/workflow-executor";
import { prisma } from "@/lib/prisma";
import type { WorkflowArtifact } from "@/lib/grounded-types";

export const workflowRunner = inngest.createFunction(
  {
    id: "workflow-runner",
    name: "Execute Queued Workflow Run",
    retries: 2,
    singleton: {
      key: "event.data.runId",
      mode: "skip",
    },
    concurrency: {
      limit: 5,
    },
    triggers: [{ event: "workflow/run.queued" }],
    onFailure: async ({ event, error }) => {
      const runId = (event.data.event.data as { runId: string }).runId;
      console.error(`[Inngest Worker] Workflow run ${runId} permanently failed: ${error.message}\n`);
      try {
        await prisma.$transaction(async (transaction) => {
          const changed = await transaction.workflowRun.updateMany({
            where: { id: runId, status: { in: ["queued", "running"] } },
            data: { status: "failed", error: error.message, finishedAt: new Date() },
          });
          if (changed.count === 0) return;

          await transaction.workflowEvent.create({
            data: { runId, type: "status_changed", message: `Workflow run failed in Inngest worker: ${error.message}` },
          });
        });
      } catch (err) {
        console.error(`[Inngest Worker] Failed to update permanent failure state for ${runId}: ${err}\n`);
      }
    },
  },
  async ({ event, step }) => {
    const runId = (event.data as { runId: string }).runId;

    // Step 0: Claim run, parse definition, and extract execution prerequisites
    const initData = await step.run("init-workflow-run", async () => {
      console.error(`[Inngest Worker] Initializing workflow run ${runId}\n`);
      return await initializeWorkflowRun(runId);
    });

    const { workflowId, workflowName, userId, definition, skillsToRun, initialContext, attempt } = initData;

    let currentContext = initialContext;
    const artifacts: WorkflowArtifact[] = [];
    let cumulativeTokens = 0;

    // Execute each skill in its own isolated, memoized Inngest step (BQ-04)
    for (let i = 0; i < skillsToRun.length; i++) {
      const skillName = skillsToRun[i];
      const stepIndex = i + 1;
      const stepName = `step-${skillName}-${stepIndex}`;

      const stepResult = await step.run(stepName, async () => {
        console.error(
          `[Inngest Worker] Executing step ${stepIndex}/${skillsToRun.length} [${skillName}] for run ${runId}\n`
        );
        return await executeWorkflowSkillStep({
          runId,
          workflowId,
          userId,
          workflowName,
          skillName,
          stepIndex,
          currentContext,
          cumulativeTokens,
        });
      });

      artifacts.push(stepResult.artifact);
      currentContext = `Previous step (${skillName}) output:\n${stepResult.output}`;
      cumulativeTokens += stepResult.tokensUsed;
    }

    // Finalize workflow execution: outcomes, delivery, and database transactions
    return await step.run("finalize-workflow-run", async () => {
      console.error(`[Inngest Worker] Finalizing workflow run ${runId}\n`);
      const result = await finalizeWorkflowExecution({
        runId,
        workflowId,
        userId,
        definition,
        artifacts,
        currentContext,
        cumulativeTokens,
        attempt,
      });

      return {
        runId,
        status: result.status,
        artifactCount: result.artifacts.length,
        totalTokens: cumulativeTokens,
      };
    });
  }
);
