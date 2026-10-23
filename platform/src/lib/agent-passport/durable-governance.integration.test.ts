import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { generateKeyPairSync, randomUUID, sign as signPossessionProof, type KeyObject } from "node:crypto";
import { test } from "node:test";

const E2E_DEACTIVATION_TIMELOCK_SECONDS = 30;
const E2E_DEACTIVATION_EXPIRY_MARGIN_MS = 1_000;
const E2E_DEACTIVATION_WAIT_MS = E2E_DEACTIVATION_TIMELOCK_SECONDS * 1_000 + E2E_DEACTIVATION_EXPIRY_MARGIN_MS;
const E2E_CONCURRENT_DEACTIVATION_TIMELOCK_SECONDS = 1;
const E2E_CONCURRENT_DEACTIVATION_WAIT_MS = E2E_CONCURRENT_DEACTIVATION_TIMELOCK_SECONDS * 1_000 + E2E_DEACTIVATION_EXPIRY_MARGIN_MS;
const E2E_CLEANUP_TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 30_000 } as const;

interface TestTrusteeKey {
  did: string;
  publicKeyHex: string;
  privateKey: Uint8Array;
  privateKeyObject: KeyObject;
}

function createTestTrusteeKey(did: string): TestTrusteeKey {
  const keyPair = generateKeyPairSync("ed25519");
  return {
    did,
    publicKeyHex: keyPair.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex"),
    privateKey: new Uint8Array(keyPair.privateKey.export({ type: "pkcs8", format: "der" }).subarray(-32)),
    privateKeyObject: keyPair.privateKey,
  };
}

test("durable governance persists, verifies, enforces, deactivates, and isolates emergency controls", {
  skip: process.env.SKILLOS_GOVERNANCE_E2E !== "1",
}, async () => {
  const envModule = await import("@next/env") as unknown as {
    default?: { loadEnvConfig: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown };
    loadEnvConfig?: (cwd: string, dev?: boolean, logger?: { info: () => void; error: () => void }) => unknown;
  };
  const loadEnvConfig = envModule.loadEnvConfig ?? envModule.default?.loadEnvConfig;
  assert.ok(loadEnvConfig, "Next.js environment loader is available.");
  loadEnvConfig(process.cwd(), false, { info: () => {}, error: () => {} });
  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl, "DATABASE_URL must be configured for the explicitly enabled E2E run.");
  const pooledDatabaseUrl = new URL(databaseUrl);
  const databaseHost = pooledDatabaseUrl.hostname;
  const directDatabaseUrl = new URL(process.env.DIRECT_URL ?? databaseUrl);
  assert.equal(
    directDatabaseUrl.hostname.toLowerCase().replace("-pooler", ""),
    databaseHost.toLowerCase().replace("-pooler", ""),
    "DIRECT_URL must resolve to the same database project as DATABASE_URL.",
  );
  assert.equal(directDatabaseUrl.pathname, pooledDatabaseUrl.pathname, "DIRECT_URL must select the same database as DATABASE_URL.");
  const expectedTarget = process.env.SKILLOS_GOVERNANCE_E2E_TARGET;
  if (expectedTarget === "temporary-neon") {
    assert.match(databaseHost, /neon\.tech$/i, "The temporary-neon target marker requires a hosted Neon DATABASE_URL.");
  } else if (expectedTarget === "disposable-local") {
    assert.ok(["127.0.0.1", "localhost", "::1"].includes(databaseHost), "The disposable-local target marker requires a loopback DATABASE_URL.");
  } else {
    assert.fail("Set SKILLOS_GOVERNANCE_E2E_TARGET to temporary-neon or disposable-local before enabling this test.");
  }

  const [{ prisma }, { createTrusteePossessionChallenge, verifyAndActivateTrustee }, killSwitch, quorum, { signPayload }] = await Promise.all([
    import("../prisma"),
    import("./consortium-registry-store"),
    import("./durable-kill-switch-store"),
    import("./durable-quorum-store"),
    import("./crypto"),
  ]);
  directDatabaseUrl.searchParams.set("connect_timeout", "5");
  const cleanupPrisma = new PrismaClient({ datasourceUrl: directDatabaseUrl.toString(), log: [] });
  const suffix = randomUUID();
  const consortiumId = `governance-e2e-${suffix}`;
  const executionTestUserId = `governance-e2e-owner-${suffix}`;
  const trustees = [
    createTestTrusteeKey(`did:web:skillos-e2e.invalid:${suffix}-1`),
    createTestTrusteeKey(`did:web:skillos-e2e.invalid:${suffix}-2`),
  ];

  try {
    await prisma.consortiumPolicy.create({
      data: {
        consortiumId,
        name: "Disposable durable governance E2E fixture",
        activationThreshold: 2,
        deactivationThreshold: 2,
        totalTrustees: 2,
        activationWindowSeconds: 3_600,
        deactivationWindowSeconds: 3_600,
        deactivationTimelockSeconds: E2E_DEACTIVATION_TIMELOCK_SECONDS,
        updatedBy: "durable-governance-e2e",
      },
    });

    for (const trustee of trustees) {
      await prisma.consortiumTrustee.create({
        data: {
          consortiumId,
          did: trustee.did,
          name: "Disposable E2E trustee",
          role: "test-only",
          publicKeyHex: trustee.publicKeyHex,
          expiresAt: BigInt(Math.floor(Date.now() / 1_000) + 86_400),
          status: "PENDING_VERIFICATION",
        },
      });
      const challenge = await createTrusteePossessionChallenge({ consortiumId, did: trustee.did });
      const signatureHex = signPossessionProof(null, Buffer.from(challenge.message), trustee.privateKeyObject).toString("hex");
      await verifyAndActivateTrustee({
        consortiumId,
        did: trustee.did,
        challengeId: challenge.id,
        nonce: challenge.nonce,
        signatureHex,
      });
    }

    const globalOrder = await killSwitch.createDurableKillSwitchOrder({
      scope: "GLOBAL",
      target: "*",
      reason: "Disposable end-to-end validation of global trustee quorum.",
      initiatedBy: "durable-governance-e2e",
      consortiumId,
    });
    assert.equal(globalOrder.status, "PENDING_CONSENSUS");

    const firstActivationVote = await killSwitch.submitDurableKillSwitchVote({
      orderId: globalOrder.orderId,
      trusteeDid: trustees[0].did,
      signatureHex: await signPayload(globalOrder.signaturePayload, trustees[0].privateKey),
    });
    assert.equal(firstActivationVote.approved, false);
    assert.equal(firstActivationVote.remainingNeeded, 1);
    await assert.rejects(
      killSwitch.submitDurableKillSwitchVote({
        orderId: globalOrder.orderId,
        trusteeDid: trustees[0].did,
        signatureHex: await signPayload(globalOrder.signaturePayload, trustees[0].privateKey),
      }),
      /already voted/i,
    );
    await assert.rejects(
      killSwitch.submitDurableKillSwitchVote({
        orderId: globalOrder.orderId,
        trusteeDid: trustees[1].did,
        signatureHex: await signPayload(globalOrder.signaturePayload, trustees[0].privateKey),
      }),
      /does not match/i,
    );
    const approvedActivation = await killSwitch.submitDurableKillSwitchVote({
      orderId: globalOrder.orderId,
      trusteeDid: trustees[1].did,
      signatureHex: await signPayload(globalOrder.signaturePayload, trustees[1].privateKey),
    });
    assert.equal(approvedActivation.approved, true);
    assert.equal(approvedActivation.order.status, "ACTIVE");
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: ["skill.review", "agent.execute"] })).blocked, true);

    await prisma.user.create({
      data: {
        id: executionTestUserId,
        email: `${executionTestUserId}@governance-e2e.invalid`,
        name: "Disposable governance execution test",
        role: "user",
      },
    });
    const executionTestSeat = await prisma.agentSeat.create({
      data: {
        userId: executionTestUserId,
        seatCode: `governance-${suffix.slice(0, 12)}`,
        skillName: "agentic_orchestrator",
      },
    });
    const { AgentCoordinatorError, startExecution } = await import("../agent-coordinator");
    await assert.rejects(
      startExecution({
        agentId: executionTestSeat.id,
        userId: executionTestUserId,
        input: { task: "Confirm the durable emergency control blocks agent queueing." },
        consentExternalProcessing: true,
      }),
      (error: unknown) => error instanceof AgentCoordinatorError && error.code === "KILL_SWITCH_ACTIVE",
      "an active durable order blocks agent execution before queueing",
    );
    assert.equal(
      await prisma.agentExecution.count({ where: { agentId: executionTestSeat.id } }),
      0,
      "a blocked agent execution must not create a queued run",
    );

    const deactivation = await killSwitch.proposeDurableKillSwitchDeactivation({
      orderId: globalOrder.orderId,
      reason: "Disposable end-to-end validation of quorum deactivation.",
      initiatedBy: "durable-governance-e2e",
    });
    assert.ok(deactivation.proposal);
    const deactivationPayload = deactivation.proposal!.signaturePayload;
    await killSwitch.submitDurableKillSwitchDeactivationVote({
      proposalId: deactivation.proposal!.proposalId,
      trusteeDid: trustees[0].did,
      signatureHex: await signPayload(deactivationPayload, trustees[0].privateKey),
    });
    const approvedDeactivation = await killSwitch.submitDurableKillSwitchDeactivationVote({
      proposalId: deactivation.proposal!.proposalId,
      trusteeDid: trustees[1].did,
      signatureHex: await signPayload(deactivationPayload, trustees[1].privateKey),
    });
    assert.equal(approvedDeactivation.approved, true);
    assert.equal(approvedDeactivation.order.status, "DEACTIVATION_SCHEDULED");
    const approvedProposal = approvedDeactivation.order.deactivationProposals.find((proposal) => proposal.proposalId === deactivation.proposal!.proposalId);
    assert.ok(approvedProposal?.approvedAt);
    assert.ok(approvedDeactivation.order.deactivatedAt);
    assert.equal(
      Date.parse(approvedDeactivation.order.deactivatedAt) - Date.parse(approvedProposal.approvedAt),
      E2E_DEACTIVATION_TIMELOCK_SECONDS * 1_000,
    );
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "skill.review" })).blocked, true);
    await new Promise((resolve) => setTimeout(resolve, E2E_DEACTIVATION_WAIT_MS));
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "skill.review" })).blocked, false);

    await prisma.consortiumPolicy.update({
      where: { consortiumId },
      data: { deactivationTimelockSeconds: E2E_CONCURRENT_DEACTIVATION_TIMELOCK_SECONDS },
    });
    const concurrentOrder = await killSwitch.createDurableKillSwitchOrder({
      scope: "GLOBAL",
      target: "*",
      reason: "Disposable validation of concurrent independent trustee approvals.",
      initiatedBy: "durable-governance-e2e",
      consortiumId,
    });
    const concurrentVotes = await Promise.all([
      killSwitch.submitDurableKillSwitchVote({
        orderId: concurrentOrder.orderId,
        trusteeDid: trustees[0].did,
        signatureHex: await signPayload(concurrentOrder.signaturePayload, trustees[0].privateKey),
      }),
      killSwitch.submitDurableKillSwitchVote({
        orderId: concurrentOrder.orderId,
        trusteeDid: trustees[1].did,
        signatureHex: await signPayload(concurrentOrder.signaturePayload, trustees[1].privateKey),
      }),
    ]);
    assert.equal(concurrentVotes.filter((vote) => vote.approved).length, 1);
    assert.equal(concurrentVotes.find((vote) => vote.approved)?.order.status, "ACTIVE");
    const concurrentDeactivation = await killSwitch.proposeDurableKillSwitchDeactivation({
      orderId: concurrentOrder.orderId,
      reason: "Disposable cleanup of concurrent governance test order.",
      initiatedBy: "durable-governance-e2e",
    });
    assert.ok(concurrentDeactivation.proposal);
    const concurrentDeactivationVotes = await Promise.all([
      killSwitch.submitDurableKillSwitchDeactivationVote({
        proposalId: concurrentDeactivation.proposal.proposalId,
        trusteeDid: trustees[0].did,
        signatureHex: await signPayload(concurrentDeactivation.proposal.signaturePayload, trustees[0].privateKey),
      }),
      killSwitch.submitDurableKillSwitchDeactivationVote({
        proposalId: concurrentDeactivation.proposal.proposalId,
        trusteeDid: trustees[1].did,
        signatureHex: await signPayload(concurrentDeactivation.proposal.signaturePayload, trustees[1].privateKey),
      }),
    ]);
    assert.equal(concurrentDeactivationVotes.filter((vote) => vote.approved).length, 1);
    await new Promise((resolve) => setTimeout(resolve, E2E_CONCURRENT_DEACTIVATION_WAIT_MS));

    const scopedCapabilityOrder = await killSwitch.createDurableKillSwitchOrder({
      scope: "CAPABILITY",
      target: "billing.*",
      reason: "Disposable end-to-end validation of capability namespace matching.",
      initiatedBy: "durable-governance-e2e",
    });
    assert.equal(scopedCapabilityOrder.active, true);
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: ["billing.refund", "agent.execute"] })).blocked, true);
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "billingAdmin.refund" })).blocked, false);
    await killSwitch.proposeDurableKillSwitchDeactivation({
      orderId: scopedCapabilityOrder.orderId,
      reason: "Disposable capability freeze cleanup after matching assertions.",
      initiatedBy: "durable-governance-e2e",
    });

    const agentOrder = await killSwitch.createDurableKillSwitchOrder({
      scope: "AGENT",
      target: "agent-seat-e2e-a",
      reason: "Disposable end-to-end validation of agent-specific matching.",
      initiatedBy: "durable-governance-e2e",
    });
    assert.equal(agentOrder.active, true);
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "agent.execute", agentId: "agent-seat-e2e-a" })).blocked, true);
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "agent.execute", agentId: "agent-seat-e2e-b" })).blocked, false);

    const expiredOrder = await killSwitch.createDurableKillSwitchOrder({
      scope: "GLOBAL",
      target: "*",
      reason: "Disposable validation of expired quorum proposals.",
      initiatedBy: "durable-governance-e2e",
      consortiumId,
    });
    await prisma.agentKillSwitchOrder.update({
      where: { orderId: expiredOrder.orderId },
      data: { proposalExpiresAt: new Date(Date.now() - 1_000) },
    });
    assert.equal((await killSwitch.getDurableKillSwitchOrder(expiredOrder.orderId))?.status, "EXPIRED");
    await assert.rejects(
      killSwitch.submitDurableKillSwitchVote({
        orderId: expiredOrder.orderId,
        trusteeDid: trustees[0].did,
        signatureHex: await signPayload(expiredOrder.signaturePayload, trustees[0].privateKey),
      }),
      /expired/i,
    );

    const tenantOrder = await killSwitch.createDurableKillSwitchOrder({
      scope: "TENANT",
      target: "tenant-e2e-a",
      tenantId: "tenant-e2e-a",
      reason: "Disposable end-to-end validation of tenant isolation.",
      initiatedBy: "durable-governance-e2e",
      consortiumId,
    });
    await killSwitch.submitDurableKillSwitchVote({
      orderId: tenantOrder.orderId,
      trusteeDid: trustees[0].did,
      signatureHex: await signPayload(tenantOrder.signaturePayload, trustees[0].privateKey),
    });
    await killSwitch.submitDurableKillSwitchVote({
      orderId: tenantOrder.orderId,
      trusteeDid: trustees[1].did,
      signatureHex: await signPayload(tenantOrder.signaturePayload, trustees[1].privateKey),
    });
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "skill.review", tenantId: "tenant-e2e-a" })).blocked, true);
    assert.equal((await killSwitch.getDurableKillSwitchStatus({ capability: "skill.review", tenantId: "tenant-e2e-b" })).blocked, false);

    const genericProposal = await quorum.createDurableQuorumProposal({
      consortiumId,
      capability: "billing.refund",
      resource: "invoice:disposable-e2e",
      intent: "Verify generic durable approval signatures.",
      createdBy: "durable-governance-e2e",
    });
    const firstQuorumVote = await quorum.submitDurableQuorumVote({
      proposalId: genericProposal.proposalId,
      trusteeDid: trustees[0].did,
      signatureHex: await signPayload(genericProposal.signaturePayload, trustees[0].privateKey),
    });
    assert.equal(firstQuorumVote.approved, false);
    const approvedQuorum = await quorum.submitDurableQuorumVote({
      proposalId: genericProposal.proposalId,
      trusteeDid: trustees[1].did,
      signatureHex: await signPayload(genericProposal.signaturePayload, trustees[1].privateKey),
    });
    assert.equal(approvedQuorum.approved, true);
    assert.equal(approvedQuorum.proposal.status, "APPROVED");
  } finally {
    try {
      await cleanupPrisma.$transaction(async (transaction) => {
        await transaction.agentSeat.deleteMany({ where: { userId: executionTestUserId } });
        await transaction.user.deleteMany({ where: { id: executionTestUserId } });
        await transaction.agentGovernanceQuorumProposal.deleteMany({ where: { consortiumId } });
        await transaction.agentKillSwitchOrder.deleteMany({ where: { consortiumId } });
        await transaction.consortiumPolicy.deleteMany({ where: { consortiumId } });
      }, E2E_CLEANUP_TRANSACTION_OPTIONS);
      const [remainingPolicies, remainingTrustees, remainingOrders, remainingProposals] = await Promise.all([
        cleanupPrisma.consortiumPolicy.count({ where: { consortiumId } }),
        cleanupPrisma.consortiumTrustee.count({ where: { consortiumId } }),
        cleanupPrisma.agentKillSwitchOrder.count({ where: { consortiumId } }),
        cleanupPrisma.agentGovernanceQuorumProposal.count({ where: { consortiumId } }),
      ]);
      assert.deepEqual([remainingPolicies, remainingTrustees, remainingOrders, remainingProposals], [0, 0, 0, 0], "all disposable governance E2E fixtures are removed");
    } finally {
      await Promise.all([prisma.$disconnect(), cleanupPrisma.$disconnect()]);
    }
  }
});
