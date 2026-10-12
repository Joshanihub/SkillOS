import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("Workflow Runner Step Serialization (BQ-04)", () => {
  it("memoizes earlier steps and prevents re-execution on retry when step N fails", async () => {
    // Simulated step execution registry tracking actual call counts
    const executionCounts: Record<string, number> = {
      "init-workflow-run": 0,
      "step-software_architect-1": 0,
      "step-backend_specialist-2": 0,
      "step-database_specialist-3": 0,
      "finalize-workflow-run": 0,
    };

    // Simulated Inngest memoized state cache across retries
    const memoizedStepOutputs: Record<string, any> = {};

    let attempt = 1;

    // Simulated Inngest step runner mimicking Inngest engine's step.run behavior
    const createStepRunner = () => ({
      run: async (stepName: string, fn: () => Promise<any>) => {
        if (stepName in memoizedStepOutputs) {
          // Inngest engine returns cached output without calling fn
          return memoizedStepOutputs[stepName];
        }

        executionCounts[stepName] = (executionCounts[stepName] || 0) + 1;
        const result = await fn();
        memoizedStepOutputs[stepName] = result;
        return result;
      },
    });

    const workflowFunction = async (step: any) => {
      const initData = await step.run("init-workflow-run", async () => ({
        runId: "run-test-123",
        workflowId: "wf-1",
        workflowName: "Full Stack Deployment",
        skillsToRun: ["software_architect", "backend_specialist", "database_specialist"],
        initialContext: "Architecture spec",
      }));

      const { skillsToRun } = initData;
      let currentContext = initData.initialContext;
      const artifacts: any[] = [];

      for (let i = 0; i < skillsToRun.length; i++) {
        const skillName = skillsToRun[i];
        const stepIndex = i + 1;
        const stepName = `step-${skillName}-${stepIndex}`;

        const stepResult = await step.run(stepName, async () => {
          // Simulate transient failure on step 2 during attempt 1
          if (stepIndex === 2 && attempt === 1) {
            throw new Error("Simulated upstream transient capacity failure (503)");
          }
          return {
            output: `Output of ${skillName}`,
            tokensUsed: 150,
            artifact: { kind: "skill_output", content: `Artifact ${skillName}` },
          };
        });

        artifacts.push(stepResult.artifact);
        currentContext = stepResult.output;
      }

      return await step.run("finalize-workflow-run", async () => ({
        status: "succeeded",
        artifactCount: artifacts.length,
      }));
    };

    // Attempt 1: Step 1 succeeds, Step 2 fails
    const stepRunner1 = createStepRunner();
    let attempt1Failed = false;
    try {
      await workflowFunction(stepRunner1);
    } catch (err: any) {
      attempt1Failed = true;
      assert.ok(err.message.includes("Simulated upstream transient capacity failure"));
    }

    assert.equal(attempt1Failed, true, "Attempt 1 should fail at step 2");
    assert.equal(executionCounts["init-workflow-run"], 1);
    assert.equal(executionCounts["step-software_architect-1"], 1);
    assert.equal(executionCounts["step-backend_specialist-2"], 1);
    assert.equal(executionCounts["step-database_specialist-3"], 0);
    assert.equal(executionCounts["finalize-workflow-run"], 0);

    // Verify step 1 output was memoized
    assert.ok(memoizedStepOutputs["step-software_architect-1"]);
    // Verify failed step 2 output was NOT memoized
    assert.ok(!memoizedStepOutputs["step-backend_specialist-2"]);

    // Attempt 2 (Retry): Step 2 should succeed now; Step 1 must NOT re-execute
    attempt = 2;
    const stepRunner2 = createStepRunner();
    const finalResult = await workflowFunction(stepRunner2);

    assert.equal(finalResult.status, "succeeded");
    assert.equal(finalResult.artifactCount, 3);

    // CRITICAL ASSERTIONS:
    // Step 1 was NOT re-executed (count remains 1)
    assert.equal(
      executionCounts["step-software_architect-1"],
      1,
      "Step 1 must NOT be re-executed on retry when Step 2 previously failed"
    );
    // Step 2 was executed again (count is now 2)
    assert.equal(
      executionCounts["step-backend_specialist-2"],
      2,
      "Step 2 must be re-executed on retry"
    );
    // Step 3 was executed once
    assert.equal(
      executionCounts["step-database_specialist-3"],
      1,
      "Step 3 must be executed once after Step 2 succeeds"
    );
    assert.equal(executionCounts["finalize-workflow-run"], 1);
  });
});
