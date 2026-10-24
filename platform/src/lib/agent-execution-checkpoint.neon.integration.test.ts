import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import {
  commitAgentExecutionResponse,
  readAgentResponseCheckpoint,
  type AgentExecutionCheckpointStore,
} from "./agent-execution-checkpoint";

test("agent provider response checkpoint persists and resumes from temporary Neon", {
  skip: process.env.SKILLOS_AGENT_EXECUTION_CHECKPOINT_E2E !== "1",
}, async () => {
  const envModule = await import("@next/env") as unknown as {
    default?: { loadEnvConfig: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown };
    loadEnvConfig?: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown;
  };
  const loadEnvConfig = envModule.loadEnvConfig ?? envModule.default?.loadEnvConfig;
  assert.ok(loadEnvConfig, "Next.js environment loader is available.");
  loadEnvConfig(process.cwd(), false, { info: () => {}, error: () => {} });

  const configuredTarget = process.env.SKILLOS_AGENT_EXECUTION_CHECKPOINT_E2E_TARGET ??
    process.env.SKILLOS_WORKFLOW_GRAPH_E2E_TARGET ??
    process.env.SKILLOS_BILLING_PREFERENCES_E2E_TARGET;
  assert.equal(configuredTarget, "temporary-neon");
  const pooledUrl = new URL(process.env.DATABASE_URL ?? "");
  const directUrl = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "");
  assert.match(pooledUrl.hostname, /neon\.tech$/i, "the selected integration target must be hosted Neon.");
  assert.equal(
    directUrl.hostname.toLowerCase().replace("-pooler", ""),
    pooledUrl.hostname.toLowerCase().replace("-pooler", ""),
    "DATABASE_URL and DIRECT_URL must target the same Neon project.",
  );
  assert.equal(directUrl.pathname, pooledUrl.pathname, "both Prisma URLs must select the same database.");
  directUrl.searchParams.set("connect_timeout", "5");

  const { PrismaClient } = await import("@prisma/client");
  const database = new PrismaClient({ datasourceUrl: directUrl.toString(), log: [] });
  const fixtureId = randomUUID();
  const userId = `agent-checkpoint-e2e-${fixtureId}`;
  const seatCode = `checkpoint-${fixtureId}`;
  let agentId: string | null = null;
  let executionId: string | null = null;
  let userCreated = false;

  const store: AgentExecutionCheckpointStore = {
    read: async (id) => database.agentExecution.findUnique({
      where: { id },
      select: { status: true, metadata: true, output: true },
    }),
    transition: async (id, expectedStatus, update) => {
      const changed = await database.agentExecution.updateMany({
        where: { id, status: expectedStatus },
        data: {
          status: update.status,
          completedAt: update.completedAt,
          ...(update.pausedReason !== undefined ? { pausedReason: update.pausedReason } : {}),
          ...(update.output !== undefined ? { output: update.output as Prisma.InputJsonValue } : {}),
          metadata: update.metadata as Prisma.InputJsonValue,
        },
      });
      return changed.count > 0;
    },
  };

  try {
    await database.user.create({
      data: { id: userId, email: `${userId}@example.invalid`, name: "Disposable agent checkpoint E2E" },
    });
    userCreated = true;
    const agent = await database.agentSeat.create({
      data: { userId, seatCode, skillName: "checkpoint-e2e-skill", config: {} },
      select: { id: true },
    });
    agentId = agent.id;
    const execution = await database.agentExecution.create({
      data: {
        agentId,
        status: "pausing",
        input: { scenario: "provider-response-checkpoint" },
        metadata: { pauseRequestedAt: new Date().toISOString() },
      },
      select: { id: true },
    });
    executionId = execution.id;

    const providerResult = { summary: "persisted provider response" };
    const paused = await commitAgentExecutionResponse({
      executionId,
      output: providerResult,
      metadata: { modelName: "checkpoint-e2e-stub", durationMs: 1 },
      store,
    });
    assert.equal(paused, "paused_checkpointed");

    const pausedRow = await database.agentExecution.findUniqueOrThrow({ where: { id: executionId } });
    const checkpoint = readAgentResponseCheckpoint(pausedRow.metadata, pausedRow.output);
    assert.equal(checkpoint.kind, "valid");
    assert.deepEqual(pausedRow.output, providerResult);
    assert.equal(pausedRow.completedAt, null);

    const queued = await database.agentExecution.updateMany({
      where: { id: executionId, status: "paused" },
      data: { status: "pending", pausedReason: null },
    });
    assert.equal(queued.count, 1);
    const claimed = await database.agentExecution.updateMany({
      where: { id: executionId, status: "pending" },
      data: { status: "running" },
    });
    assert.equal(claimed.count, 1);

    const reusable = readAgentResponseCheckpoint(pausedRow.metadata, pausedRow.output);
    assert.equal(reusable.kind, "valid");
    if (reusable.kind !== "valid") throw new Error("Expected a valid saved provider response.");
    const completed = await commitAgentExecutionResponse({
      executionId,
      output: reusable.output,
      reusedCheckpoint: true,
      store,
    });
    assert.equal(completed, "completed");

    const completedRow = await database.agentExecution.findUniqueOrThrow({ where: { id: executionId } });
    assert.equal(completedRow.status, "success");
    assert.deepEqual(completedRow.output, providerResult);
    assert.ok(completedRow.completedAt instanceof Date);
    assert.equal((completedRow.metadata as Record<string, unknown>).responseCheckpointVersion, undefined);
    assert.equal(typeof (completedRow.metadata as Record<string, unknown>).providerResponseResumedAt, "string");
    assert.equal(await commitAgentExecutionResponse({ executionId, output: providerResult, store }), "already_finalized");
  } finally {
    try {
      if (executionId) {
        await database.agentExecution.deleteMany({ where: { id: executionId } });
        assert.equal(await database.agentExecution.findUnique({ where: { id: executionId }, select: { id: true } }), null);
      }
      if (agentId) {
        await database.agentSeat.deleteMany({ where: { id: agentId } });
        assert.equal(await database.agentSeat.findUnique({ where: { id: agentId }, select: { id: true } }), null);
      }
      if (userCreated) {
        await database.user.deleteMany({ where: { id: userId } });
        assert.equal(await database.user.findUnique({ where: { id: userId }, select: { id: true } }), null);
      }
    } finally {
      await database.$disconnect();
    }
  }
});
