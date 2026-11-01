import test from "node:test";
import assert from "node:assert/strict";
import { 
  MultiRegionDatabaseRouter, 
  parseLsn, 
  formatLsn, 
  compareLsn 
} from "./multi-region-routing";
import { CircuitState } from "./db-circuit-breaker";

test("multi-region routing: parseLsn and formatLsn maintain exact 64-bit fidelity", () => {
  const lsnStr = "0/16B3748";
  const parsed = parseLsn(lsnStr);
  assert.equal(parsed, 23803720n);
  assert.equal(formatLsn(parsed), "0/16B3748");

  const highLsn = "1F/A000450";
  const parsedHigh = parseLsn(highLsn);
  assert.equal(formatLsn(parsedHigh), "1F/A000450");

  assert.equal(compareLsn("0/16B3748", "0/16B3749"), -1);
  assert.equal(compareLsn("0/16B3749", "0/16B3748"), 1);
  assert.equal(compareLsn("0/16B3748", "0/16B3748"), 0);
  assert.equal(compareLsn("1/0", "0/FFFFFFFF"), 1);
});

test("multi-region routing: write operations always route to primary", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://user:pass@primary-pooler.ap-southeast-1.aws.neon.tech/neondb",
    replicas: [
      { region: "us-east-1", url: "postgresql://user:pass@replica-us.us-east-1.aws.neon.tech/neondb" },
      { region: "eu-central-1", url: "postgresql://user:pass@replica-eu.eu-central-1.aws.neon.tech/neondb" },
    ],
  });

  const decision = router.routeOperation({
    operationType: "write",
    countryCode: "US",
  });

  assert.equal(decision.isPrimary, true);
  assert.equal(decision.targetRegion, "ap-southeast-1");
  assert.equal(decision.reason, "write_operation");
});

test("multi-region routing: geo-routes reads to closest regional replica", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://user:pass@primary-pooler.ap-southeast-1.aws.neon.tech/neondb",
    replicas: [
      { region: "us-east-1", url: "postgresql://user:pass@replica-us.us-east-1.aws.neon.tech/neondb" },
      { region: "eu-central-1", url: "postgresql://user:pass@replica-eu.eu-central-1.aws.neon.tech/neondb" },
    ],
  });

  // US request
  const usDecision = router.routeOperation({
    operationType: "read",
    countryCode: "US",
  });
  assert.equal(usDecision.isPrimary, false);
  assert.equal(usDecision.targetRegion, "us-east-1");
  assert.equal(usDecision.reason, "geo_nearest");

  // Germany request
  const euDecision = router.routeOperation({
    operationType: "read",
    countryCode: "DE",
  });
  assert.equal(euDecision.isPrimary, false);
  assert.equal(euDecision.targetRegion, "eu-central-1");
  assert.equal(euDecision.reason, "geo_nearest");

  // Unmapped country defaults to primary
  const apacDecision = router.routeOperation({
    operationType: "read",
    countryCode: "SG",
  });
  assert.equal(apacDecision.isPrimary, true);
  assert.equal(apacDecision.targetRegion, "ap-southeast-1");
});

test("multi-region routing: FS-35 WAL LSN gate routes to replica when caught up, and primary when lagging", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://replica-us" },
    ],
  });

  const sessionId = "sess_agent_wal";
  const commitLsn = "0/2000000";

  // Record write with commit LSN
  router.recordWrite(sessionId, commitLsn);

  // 1. Replica is lagging at 0/1F00000 -> Routes to Primary with reason 'causal_lsn_lag'
  router.recordReplicaReplayPosition("us-east-1", "0/1F00000");
  const laggingDecision = router.routeOperation({
    operationType: "read",
    sessionId,
    countryCode: "US",
  });
  assert.equal(laggingDecision.isPrimary, true);
  assert.equal(laggingDecision.reason, "causal_lsn_lag");
  assert.equal(laggingDecision.requiredLsn, commitLsn);
  assert.equal(laggingDecision.replayedLsn, "0/1F00000");

  // 2. Replica catches up and replays to 0/2000000 -> Unlocks regional replica read immediately!
  router.recordReplicaReplayPosition("us-east-1", "0/2000000");
  const caughtUpDecision = router.routeOperation({
    operationType: "read",
    sessionId,
    countryCode: "US",
  });
  assert.equal(caughtUpDecision.isPrimary, false);
  assert.equal(caughtUpDecision.targetRegion, "us-east-1");
  assert.equal(caughtUpDecision.reason, "causal_lsn_satisfied");

  // 3. Replica is ahead at 0/2500000 -> Continues to route to regional replica
  router.recordReplicaReplayPosition("us-east-1", "0/2500000");
  const aheadDecision = router.routeOperation({
    operationType: "read",
    sessionId,
    countryCode: "US",
  });
  assert.equal(aheadDecision.isPrimary, false);
  assert.equal(aheadDecision.targetRegion, "us-east-1");
  assert.equal(aheadDecision.reason, "causal_lsn_satisfied");
});

test("multi-region routing: RYOW time-window fallback when no LSN is provided", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    ryowWindowMs: 1000,
    replicas: [
      { region: "us-east-1", url: "postgresql://replica-us" },
    ],
  });

  const sessionId = "sess_agent_legacy";
  router.recordWrite(sessionId); // No LSN provided

  const pinnedRead = router.routeOperation({
    operationType: "read",
    sessionId,
    countryCode: "US",
  });
  assert.equal(pinnedRead.isPrimary, true);
  assert.equal(pinnedRead.isRyowPinned, true);
  assert.equal(pinnedRead.reason, "ryow_session_window");
});

test("multi-region routing: executeRouted retries on Primary if Replica query fails", async () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://replica-broken" },
    ],
  });

  let replicaAttempted = false;
  let primaryAttempted = false;

  const result = await router.executeRouted(
    { operationType: "read", countryCode: "US" },
    async (url, region) => {
      if (region === "us-east-1") {
        replicaAttempted = true;
        throw new Error("Connection timeout P1001");
      }
      if (region === "ap-southeast-1") {
        primaryAttempted = true;
        return { success: true, from: region };
      }
      throw new Error("Unknown region");
    }
  );

  assert.equal(replicaAttempted, true);
  assert.equal(primaryAttempted, true);
  assert.deepEqual(result, { success: true, from: "ap-southeast-1" });
});

test("multi-region routing: telemetry captures regional distribution and replayed LSN", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://us" },
    ],
  });

  router.recordReplicaReplayPosition("us-east-1", "0/1A00000");
  router.routeOperation({ operationType: "write" });
  router.routeOperation({ operationType: "read", countryCode: "US" });
  router.routeOperation({ operationType: "read", countryCode: "SG" });

  const telemetry = router.getTelemetry();
  assert.equal(telemetry.length, 2);

  const primary = telemetry.find((t) => t.region === "ap-southeast-1")!;
  assert.equal(primary.writeQueries, 1);
  assert.equal(primary.readQueries, 1);
  assert.equal(primary.circuitBreakerState, CircuitState.CLOSED);

  const us = telemetry.find((t) => t.region === "us-east-1")!;
  assert.equal(us.writeQueries, 0);
  assert.equal(us.readQueries, 1);
  assert.equal(us.lastReplayedLsn, "0/1A00000");
});
