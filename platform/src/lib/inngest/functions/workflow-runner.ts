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
  WorkflowExecutionError,
} from "@/lib/workflow-executor";
import { prisma } from "@/lib/prisma";
import type { WorkflowArtifact } from "@/lib/grounded-types";
import { executeWorkflowGraph } from "@/lib/workflow-graph";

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
            where: { id: runId, status: { in: ["queued", "running", "finalizing"] } },
            data: { status: "failed", error: error.message, finishedAt: new Date() },
          });
          const failedAttempts = await transaction.workflowRunAttempt.updateMany({
            where: { runId, status: "claimed" },
            data: { status: "failed", error: error.message, finishedAt: new Date() },
          });
          if (changed.count === 0 && failedAttempts.count === 0) return;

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

    const { workflowId, workflowName, userId, tenantId, definition, graph, hasPersistedGraph, runInput, skillsToRun, initialContext, attempt } = initData;

    let currentContext = initialContext;
    const artifacts: WorkflowArtifact[] = [];
    let cumulativeTokens = 0;

    if (hasPersistedGraph) {
      const graphSummary = await executeWorkflowGraph<Awaited<ReturnType<typeof executeWorkflowSkillStep>>>({
        graph,
        runInput,
        initialContext,
        executeStage: async (stage, stageIndex, stageContext, tokensSoFar) => {
          return step.run(`graph-stage-${stage.id}`, async () => {
            console.error(`[Inngest Worker] Executing graph stage ${stageIndex + 1} [${stage.skillName}] for run ${runId}\n`);
            try {
              return {
                kind: "executed" as const,
                value: await executeWorkflowSkillStep({
                  runId,
                  workflowId,
                  userId,
                  tenantId,
                  workflowName,
                  skillName: stage.skillName,
                  stagePurpose: stage.purpose,
                  stepIndex: stageIndex + 1,
                  currentContext: stageContext,
                  cumulativeTokens: tokensSoFar,
                }),
              };
            } catch (error) {
              if (error instanceof WorkflowExecutionError && error.context?.step === "kill_switch") {
                return { kind: "blocked" as const, orderId: error.context.orderId ?? "unknown" };
              }
              if (error instanceof WorkflowExecutionError && error.context?.step === "kill_switch_check_failed") {
                return { kind: "control_unavailable" as const };
              }
              throw error;
            }
          });
        },
        onStageSkipped: async (stage, reason) => {
          await step.run(`graph-skip-${stage.id}`, async () => {
            await prisma.workflowEvent.create({
              data: {
                runId,
                type: "stage_skipped",
                message: `Workflow stage ${stage.id} was skipped because its condition or dependencies did not match.`,
                metadata: JSON.stringify({ stageId: stage.id, skillName: stage.skillName, reason }),
              },
            });
          });
        },
      });

      artifacts.push(...graphSummary.stages.flatMap((stageRun) =>
        stageRun.status === "succeeded" && stageRun.value ? [stageRun.value.artifact] : []
      ));
      currentContext = graphSummary.finalContext;
      cumulativeTokens = graphSummary.cumulativeTokens;

      const stoppedGraph = graphSummary.stopped;
      if (stoppedGraph) {
        const controlUnavailable = stoppedGraph.kind === "control_unavailable";
        const reason = stoppedGraph.kind === "control_unavailable"
          ? "Workflow failed closed because emergency-control state could not be verified."
          : `Workflow cancelled by active emergency order ${stoppedGraph.orderId}.`;
        const finalStatus = stoppedGraph.kind === "control_unavailable" ? "failed" : "cancelled";
        await step.run("record-graph-emergency-control-stop", async () => {
          await prisma.$transaction(async (transaction) => {
            const stopped = await transaction.workflowRun.updateMany({
              where: { id: runId, status: "running" },
              data: { status: finalStatus, error: reason, finishedAt: new Date() },
            });
            const failedAttempt = await transaction.workflowRunAttempt.updateMany({
              where: { runId, attempt, status: "claimed" },
              data: { status: "failed", error: reason, finishedAt: new Date() },
            });
            if (stopped.count > 0 || failedAttempt.count > 0) {
              await transaction.workflowEvent.create({
                data: {
                  runId,
                  type: "status_changed",
                  message: controlUnavailable
                    ? "Workflow failed closed because emergency-control state was unavailable."
                    : "Workflow cancelled because an active emergency control blocked a graph stage.",
                  metadata: JSON.stringify({
                    stageId: stoppedGraph.stageId,
                    orderId: stoppedGraph.kind === "blocked" ? stoppedGraph.orderId : undefined,
                    controlUnavailable,
                  }),
                },
              });
            }
          });
          return { runId, status: finalStatus };
        });
        return { runId, status: finalStatus, artifactCount: artifacts.length, totalTokens: cumulativeTokens };
      }
      if (!graphSummary.stages.some((stageRun) => stageRun.status === "succeeded")) {
        throw new WorkflowExecutionError("No workflow stage matched the run input or completed dependencies.", {
          workflowId,
          step: "graph_no_executable_stages",
        });
      }
    } else {
      // Preserve historical step names so already-queued retries keep their durable memoization IDs.
      for (let i = 0; i < skillsToRun.length; i++) {
        const skillName = skillsToRun[i];
        const stepIndex = i + 1;
        const stepName = `step-${skillName}-${stepIndex}`;

        const stepOutcome = await step.run(stepName, async () => {
          console.error(
            `[Inngest Worker] Executing step ${stepIndex}/${skillsToRun.length} [${skillName}] for run ${runId}\n`
          );
          try {
            return {
              outcome: "executed" as const,
              result: await executeWorkflowSkillStep({
                runId,
                workflowId,
                userId,
                tenantId,
                workflowName,
                skillName,
                stepIndex,
                currentContext,
                cumulativeTokens,
              }),
            };
          } catch (error) {
            if (error instanceof WorkflowExecutionError && error.context?.step === "kill_switch") {
              return { outcome: "blocked" as const, orderId: error.context.orderId ?? "unknown" };
            }
            if (error instanceof WorkflowExecutionError && error.context?.step === "kill_switch_check_failed") {
              return { outcome: "control_unavailable" as const };
            }
            throw error;
          }
        });

        if (stepOutcome.outcome === "blocked" || stepOutcome.outcome === "control_unavailable") {
          const controlUnavailable = stepOutcome.outcome === "control_unavailable";
          const reason = controlUnavailable
            ? "Workflow failed closed because emergency-control state could not be verified."
            : `Workflow cancelled by active emergency order ${stepOutcome.orderId}.`;
          const finalStatus = controlUnavailable ? "failed" : "cancelled";
          await step.run(`record-emergency-control-stop-${stepIndex}`, async () => {
            await prisma.$transaction(async (transaction) => {
              const stopped = await transaction.workflowRun.updateMany({
                where: { id: runId, status: "running" },
                data: { status: finalStatus, error: reason, finishedAt: new Date() },
              });
              const failedAttempt = await transaction.workflowRunAttempt.updateMany({
                where: { runId, attempt, status: "claimed" },
                data: { status: "failed", error: reason, finishedAt: new Date() },
              });
              if (stopped.count > 0 || failedAttempt.count > 0) {
                await transaction.workflowEvent.create({
                  data: {
                    runId,
                    type: "status_changed",
                    message: controlUnavailable
                      ? "Workflow failed closed because emergency-control state was unavailable."
                      : "Workflow cancelled because an active emergency control blocked the next execution step.",
                    metadata: JSON.stringify({
                      orderId: stepOutcome.outcome === "blocked" ? stepOutcome.orderId : undefined,
                      controlUnavailable,
                      stepIndex,
                      skillName,
                    }),
                  },
                });
              }
            });
            return { runId, status: finalStatus };
          });
          return { runId, status: finalStatus, artifactCount: artifacts.length, totalTokens: cumulativeTokens };
        }
        const stepResult = stepOutcome.result;
        artifacts.push(stepResult.artifact);
        currentContext = `Previous step (${skillName}) output:\n${stepResult.output}`;
        cumulativeTokens += stepResult.tokensUsed;
      }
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
