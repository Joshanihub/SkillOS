import test from "node:test";
import assert from "node:assert/strict";
import { MultiRegionDatabaseRouter } from "./multi-region-routing";
import { MultiRegionLsnHeartbeatWorker } from "./multi-region-heartbeat";

test("heartbeat: polls replicas and synchronizes replay LSN with router", async () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://replica-us" },
      { region: "eu-central-1", url: "postgresql://replica-eu" },
    ],
  });

  const replicaLsns: Record<string, string> = {
    "us-east-1": "0/1800000",
    "eu-central-1": "0/1750000",
  };

  const worker = new MultiRegionLsnHeartbeatWorker({
    router,
    primaryLsnQueryFn: async () => "0/1800000",
    queryFn: async (region) => replicaLsns[region] || null,
  });

  // Run a single polling pass
  const statuses = await worker.pollAllReplicas();
  assert.equal(statuses.size, 2);

  const usStatus = statuses.get("us-east-1")!;
  assert.equal(usStatus.lastReplayedLsn, "0/1800000");
  assert.equal(usStatus.lagBytes, 0n);
  assert.equal(usStatus.isHealthy, true);

  const euStatus = statuses.get("eu-central-1")!;
  assert.equal(euStatus.lastReplayedLsn, "0/1750000");
  assert.ok(euStatus.lagBytes > 0n); // Lagging behind primary
  assert.equal(euStatus.isHealthy, true);

  // Router should now reflect the updated positions
  assert.equal(router.isReplicaCaughtUp("us-east-1", "0/1800000"), true);
  assert.equal(router.isReplicaCaughtUp("eu-central-1", "0/1800000"), false);
});

test("heartbeat: emits lsn_update events during polling", async () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://replica-us" },
    ],
  });

  const worker = new MultiRegionLsnHeartbeatWorker({
    router,
    primaryLsnQueryFn: async () => "0/2000000",
    queryFn: async () => "0/1F50000",
  });

  let eventReceived: any = null;
  worker.on("lsn_update", (evt) => {
    eventReceived = evt;
  });

  await worker.pollAllReplicas();

  assert.ok(eventReceived);
  assert.equal(eventReceived.region, "us-east-1");
  assert.equal(eventReceived.replayedLsn, "0/1F50000");
  assert.equal(eventReceived.primaryLsn, "0/2000000");
});

test("heartbeat: handles replica failure and degrades health after threshold", async () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://replica-us" },
    ],
  });

  let shouldFail = true;
  const worker = new MultiRegionLsnHeartbeatWorker({
    router,
    maxConsecutiveFailures: 2,
    queryFn: async () => {
      if (shouldFail) throw new Error("Socket connection timed out");
      return "0/1A00000";
    },
  });

  // Failure 1
  await worker.pollAllReplicas();
  let status = worker.getStatus("us-east-1")!;
  assert.equal(status.consecutiveFailures, 1);
  assert.equal(status.isHealthy, true);

  // Failure 2 (reaches threshold 2)
  await worker.pollAllReplicas();
  status = worker.getStatus("us-east-1")!;
  assert.equal(status.consecutiveFailures, 2);
  assert.equal(status.isHealthy, false); // Degraded!
});
