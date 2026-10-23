import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { executeWorkflowGraph, normalizeWorkflowGraph } from "./workflow-graph";

const CLEANUP_TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 30_000 } as const;

test("persisted conditional graph initializes and routes against temporary Neon", {
  skip: process.env.SKILLOS_WORKFLOW_GRAPH_E2E !== "1",
}, async () => {
  const envModule = await import("@next/env") as unknown as {
    default?: { loadEnvConfig: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown };
    loadEnvConfig?: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown;
  };
  const loadEnvConfig = envModule.loadEnvConfig ?? envModule.default?.loadEnvConfig;
  assert.ok(loadEnvConfig, "Next.js environment loader is available.");
  loadEnvConfig(process.cwd(), false, { info: () => {}, error: () => {} });

  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl, "DATABASE_URL must be configured for this explicitly enabled E2E run.");
  const pooledUrl = new URL(databaseUrl);
  const directUrl = new URL(process.env.DIRECT_URL ?? databaseUrl);
  assert.equal(process.env.SKILLOS_WORKFLOW_GRAPH_E2E_TARGET, "temporary-neon");
  assert.match(pooledUrl.hostname, /neon\.tech$/i, "temporary-neon target requires a hosted Neon database.");
  assert.equal(
    directUrl.hostname.toLowerCase().replace("-pooler", ""),
    pooledUrl.hostname.toLowerCase().replace("-pooler", ""),
    "DATABASE_URL and DIRECT_URL must point to the same Neon project.",
  );
  assert.equal(directUrl.pathname, pooledUrl.pathname, "DATABASE_URL and DIRECT_URL must select the same database.");

  directUrl.searchParams.set("connect_timeout", "5");
  const cleanupPrisma = new PrismaClient({ datasourceUrl: directUrl.toString(), log: [] });
  const runtimeEnvironment = process.env as Record<string, string | undefined>;
  const previousNodeEnvironment = runtimeEnvironment.NODE_ENV;
  let importedModules: Awaited<Promise<[
    typeof import("./prisma"),
    typeof import("./workflow-executor"),
    typeof import("./workflow-approval"),
  ]>>;
  try {
    // Hosted Neon is permitted here only because the test requires the explicit
    // temporary-neon marker and targets the production-like application guard.
    runtimeEnvironment.NODE_ENV = "production";
    importedModules = await Promise.all([
      import("./prisma"),
      import("./workflow-executor"),
      import("./workflow-approval"),
    ]);
  } finally {
    if (previousNodeEnvironment === undefined) delete runtimeEnvironment.NODE_ENV;
    else runtimeEnvironment.NODE_ENV = previousNodeEnvironment;
  }
  const [{ prisma }, { initializeWorkflowRun }, { createWorkflowRunRevisionMetadata }] = importedModules;
  const fixtureId = randomUUID();
  const userId = `workflow-graph-e2e-${fixtureId}`;
  const userEmail = `${userId}@example.invalid`;
  let workflowId: string | null = null;

  try {
    await prisma.user.create({ data: { id: userId, email: userEmail, name: "Disposable workflow graph E2E" } });
    const graph = normalizeWorkflowGraph([
      {
        id: "alpha",
        skillName: "alpha_skill",
        purpose: "Execute the alpha path for this data-only integration check.",
        dependsOn: [],
        condition: { path: "route.kind", operator: "equals", value: "alpha" },
      },
      {
        id: "beta",
        skillName: "beta_skill",
        purpose: "Execute the beta path for this data-only integration check.",
        dependsOn: [],
        condition: { path: "route.kind", operator: "equals", value: "beta" },
      },
      {
        id: "join",
        skillName: "join_skill",
        purpose: "Combine the successful conditional branch.",
        dependsOn: ["alpha", "beta"],
        dependencyPolicy: "any",
      },
    ], "conditional");
    const skillSequence = graph.stages.map((stage) => stage.skillName);
    const definition = JSON.stringify({
      trigger: "manual",
      skills: skillSequence,
      steps: skillSequence,
      skillName: skillSequence[0],
      outcome: "Record the selected path.",
      delivery: "none",
      topology: graph.topology,
      stages: graph.stages,
    });
    const workflow = await prisma.workflow.create({
      data: {
        userId,
        name: "Disposable conditional graph E2E",
        status: "ready",
        triggerType: "manual",
        requiresApproval: false,
        definition,
      },
    });
    workflowId = workflow.id;
    const run = await prisma.workflowRun.create({
      data: {
        workflowId,
        initiatedBy: userId,
        status: "queued",
        input: JSON.stringify({ route: { kind: "alpha" } }),
        events: {
          create: {
            type: "queued",
            message: "Disposable graph initialization check.",
            metadata: createWorkflowRunRevisionMetadata(definition, workflow),
          },
        },
      },
    });

    const initialized = await initializeWorkflowRun(run.id);
    assert.equal(initialized.hasPersistedGraph, true);
    assert.equal(initialized.graph.topology, "conditional");
    assert.deepEqual(initialized.skillsToRun, skillSequence);
    assert.deepEqual(initialized.runInput, { route: { kind: "alpha" } });

    const executedIds: string[] = [];
    const execution = await executeWorkflowGraph({
      graph: initialized.graph,
      runInput: initialized.runInput,
      initialContext: initialized.initialContext,
      executeStage: async (stage) => {
        executedIds.push(stage.id);
        return { kind: "executed" as const, value: { output: `verified ${stage.id}`, tokensUsed: 0 } };
      },
    });
    assert.deepEqual(executedIds, ["alpha", "join"]);
    assert.deepEqual(execution.stages.map((stageRun) => [stageRun.stage.id, stageRun.status]), [
      ["alpha", "succeeded"],
      ["beta", "skipped"],
      ["join", "succeeded"],
    ]);
    assert.match(execution.finalContext, /verified join/);

    const persistedRun = await prisma.workflowRun.findUnique({ where: { id: run.id } });
    assert.equal(persistedRun?.status, "running");
    assert.equal(await prisma.workflowRunAttempt.count({ where: { runId: run.id } }), 1);
  } finally {
    try {
      await cleanupPrisma.$transaction(async (transaction) => {
        if (workflowId) await transaction.workflowRun.deleteMany({ where: { workflowId } });
        if (workflowId) await transaction.workflow.deleteMany({ where: { id: workflowId, userId } });
        await transaction.user.deleteMany({ where: { id: userId } });
      }, CLEANUP_TRANSACTION_OPTIONS);
      const [remainingUser, remainingWorkflow] = await Promise.all([
        cleanupPrisma.user.count({ where: { id: userId } }),
        cleanupPrisma.workflow.count({ where: { id: workflowId ?? "" } }),
      ]);
      assert.deepEqual([remainingUser, remainingWorkflow], [0, 0], "all temporary workflow graph fixtures are removed");
    } finally {
      await Promise.all([prisma.$disconnect(), cleanupPrisma.$disconnect()]);
    }
  }
});
