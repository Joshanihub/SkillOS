/**
 * platform/src/lib/inngest/functions/workflow-runner.ts
 *
 * BQ-01: Inngest function that executes queued SkillOS workflows asynchronously
 * across durable serverless steps without blocking HTTP connections on Vercel.
 */

import { inngest } from "../client";
import { executeSingleWorkflowRun } from "@/lib/workflow-executor";

export const workflowRunner = inngest.createFunction(
  {
    id: "workflow-runner",
    name: "Execute Queued Workflow Run",
    retries: 2,
    concurrency: {
      limit: 5,
    },
    triggers: [{ event: "workflow/run.queued" }],
  },
  async ({ event, step }) => {
    const runId = (event.data as { runId: string }).runId;

    return await step.run("execute-workflow-run", async () => {
      process.stderr.write(`[Inngest Worker] Executing workflow run ${runId}\n`);
      const result = await executeSingleWorkflowRun(runId);
      return {
        runId,
        status: result.status,
        artifactCount: result.artifacts.length,
        error: result.error,
      };
    });
  }
);
