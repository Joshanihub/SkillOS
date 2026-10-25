import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

test("persisted execution outcomes produce a scoped, evidence-based anomaly assessment", {
  skip: process.env.SKILLOS_ANOMALY_SENTRY_E2E !== "1",
}, async () => {
  const envModule = await import("@next/env") as unknown as {
    default?: { loadEnvConfig: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown };
    loadEnvConfig?: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown;
  };
  const loadEnvConfig = envModule.loadEnvConfig ?? envModule.default?.loadEnvConfig;
  assert.ok(loadEnvConfig, "Next.js environment loader is available.");
  loadEnvConfig(process.cwd(), false, { info: () => {}, error: () => {} });

  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl, "DATABASE_URL must be configured for this explicitly enabled test.");
  const database = new URL(databaseUrl);
  const directDatabase = new URL(process.env.DIRECT_URL ?? databaseUrl);
  const target = process.env.SKILLOS_ANOMALY_SENTRY_E2E_TARGET;
  if (target === "temporary-neon") {
    assert.match(database.hostname, /neon\.tech$/i, "temporary-neon target marker requires Neon.");
  } else if (target === "disposable-local") {
    assert.ok(["127.0.0.1", "localhost", "::1"].includes(database.hostname), "disposable-local target marker requires loopback.");
  } else {
    assert.fail("Set SKILLOS_ANOMALY_SENTRY_E2E_TARGET to temporary-neon or disposable-local.");
  }
  assert.equal(
    directDatabase.hostname.toLowerCase().replace("-pooler", ""),
    database.hostname.toLowerCase().replace("-pooler", ""),
    "DATABASE_URL and DIRECT_URL must use the same database host.",
  );
  assert.equal(directDatabase.pathname, database.pathname, "DATABASE_URL and DIRECT_URL must use the same database.");

  const runtimeEnvironment = process.env as Record<string, string | undefined>;
  const previousNodeEnvironment = runtimeEnvironment.NODE_ENV;
  if (target === "temporary-neon") runtimeEnvironment.NODE_ENV = "production";
  let modules: Awaited<Promise<[
    typeof import("../prisma"),
    typeof import("./anomaly-sentry-store"),
    typeof import("../agent-coordinator"),
    typeof import("./anomaly-sentry-route"),
  ]>>;
  try {
    modules = await Promise.all([
      import("../prisma"),
      import("./anomaly-sentry-store"),
      import("../agent-coordinator"),
      import("./anomaly-sentry-route"),
    ]);
  } finally {
    if (previousNodeEnvironment === undefined) delete runtimeEnvironment.NODE_ENV;
    else runtimeEnvironment.NODE_ENV = previousNodeEnvironment;
  }

  const [{ prisma }, { readAgentExecutionAnomalyCounts }, { getAgentSeat }, { createAnomalySentryGetHandler }] = modules;
  const fixture = randomUUID();
  const ownerId = `anomaly-owner-${fixture}`;
  const outsiderId = `anomaly-outsider-${fixture}`;
  const now = new Date();
  let agentId: string | null = null;

  try {
    await prisma.user.createMany({
      data: [
        { id: ownerId, email: `${ownerId}@example.invalid`, name: "Disposable anomaly owner" },
        { id: outsiderId, email: `${outsiderId}@example.invalid`, name: "Disposable anomaly outsider" },
      ],
    });
    const seat = await prisma.agentSeat.create({
      data: {
        userId: ownerId,
        seatCode: `anomaly-${fixture.slice(0, 18)}`,
        skillName: "integration-test-skill",
      },
      select: { id: true },
    });
    agentId = seat.id;

    const baselineStartedAt = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1_000);
    const recentCompletedAt = new Date(now.getTime() - 60 * 60 * 1_000);
    const longRunningStartedAt = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1_000);
    const burstStartedAt = new Date(now.getTime() - 2 * 60 * 1_000);
    await prisma.agentExecution.createMany({
      data: [
        ...Array.from({ length: 9 }, () => ({ agentId: seat.id, status: "success", startedAt: baselineStartedAt, completedAt: baselineStartedAt })),
        { agentId: seat.id, status: "failed", startedAt: baselineStartedAt, completedAt: baselineStartedAt },
        { agentId: seat.id, status: "terminated", startedAt: baselineStartedAt },
        { agentId: seat.id, status: "paused", startedAt: baselineStartedAt },
        ...Array.from({ length: 2 }, () => ({ agentId: seat.id, status: "success", startedAt: longRunningStartedAt, completedAt: recentCompletedAt })),
        ...Array.from({ length: 8 }, () => ({ agentId: seat.id, status: "failed", startedAt: longRunningStartedAt, completedAt: recentCompletedAt })),
        ...Array.from({ length: 5 }, () => ({ agentId: seat.id, status: "pending", startedAt: burstStartedAt })),
      ],
    });

    const counts = await readAgentExecutionAnomalyCounts(seat.id, now);
    assert.deepEqual(counts, {
      baselineExecutionStartCount: 12,
      baselineSuccessCount: 9,
      baselineFailureCount: 1,
      recentSuccessCount: 2,
      recentFailureCount: 8,
      burstExecutionCount: 5,
    });

    const ownerHandler = createAnomalySentryGetHandler({
      authenticate: async () => ({ user: { id: ownerId } }),
      findAccessibleAgent: getAgentSeat,
      readExecutionCounts: readAgentExecutionAnomalyCounts,
      now: () => now,
    });
    const ownerResponse = await ownerHandler(new Request(`https://skillos.example/api/agent-passport/anomaly-sentry?agentId=${encodeURIComponent(seat.id)}`));
    const assessment = await ownerResponse.json();
    assert.equal(ownerResponse.status, 200);
    assert.equal(assessment.recommendedAction, "MANUAL_REVIEW");
    assert.equal(assessment.containmentApplied, false);
    assert.ok(assessment.flags.includes("RECENT_FAILURE_RATE_SPIKE"));
    assert.ok(assessment.flags.includes("EXECUTION_BURST_ABOVE_HISTORICAL_BASELINE"));

    const outsiderHandler = createAnomalySentryGetHandler({
      authenticate: async () => ({ user: { id: outsiderId } }),
      findAccessibleAgent: getAgentSeat,
      readExecutionCounts: async () => {
        assert.fail("inaccessible agents must not trigger an execution-history read");
      },
    });
    const outsiderResponse = await outsiderHandler(new Request(`https://skillos.example/api/agent-passport/anomaly-sentry?agentId=${encodeURIComponent(seat.id)}`));
    assert.equal(outsiderResponse.status, 404);
  } finally {
    if (agentId) await prisma.agentExecution.deleteMany({ where: { agentId } });
    await prisma.agentSeat.deleteMany({ where: { userId: ownerId } });
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, outsiderId] } } });
    const [remainingUsers, remainingSeats, remainingExecutions] = await Promise.all([
      prisma.user.count({ where: { id: { in: [ownerId, outsiderId] } } }),
      prisma.agentSeat.count({ where: { userId: ownerId } }),
      agentId ? prisma.agentExecution.count({ where: { agentId } }) : Promise.resolve(0),
    ]);
    assert.deepEqual([remainingUsers, remainingSeats, remainingExecutions], [0, 0, 0], "all temporary anomaly E2E rows are removed");
  }
});
