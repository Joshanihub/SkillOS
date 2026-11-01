import test from "node:test";
import assert from "node:assert/strict";
import { MultiRegionDatabaseRouter } from "./multi-region-routing";
import { CircuitState } from "./db-circuit-breaker";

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

test("multi-region routing: RYOW session pinning routes reads to primary within consistency window", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://user:pass@primary-pooler.ap-southeast-1.aws.neon.tech/neondb",
    ryowWindowMs: 1000,
    replicas: [
      { region: "us-east-1", url: "postgresql://user:pass@replica-us.us-east-1.aws.neon.tech/neondb" },
    ],
  });

  const sessionId = "sess_agent_123";

  // Before write: routes to US replica
  const initialRead = router.routeOperation({
    operationType: "read",
    sessionId,
    countryCode: "US",
  });
  assert.equal(initialRead.targetRegion, "us-east-1");

  // Record write mutation
  router.recordWrite(sessionId);

  // Immediately after write: pinned to primary (RYOW)
  const pinnedRead = router.routeOperation({
    operationType: "read",
    sessionId,
    countryCode: "US",
  });
  assert.equal(pinnedRead.isPrimary, true);
  assert.equal(pinnedRead.isRyowPinned, true);
  assert.equal(pinnedRead.targetRegion, "ap-southeast-1");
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

test("multi-region routing: telemetry captures regional distribution", () => {
  MultiRegionDatabaseRouter.resetInstance();
  const router = MultiRegionDatabaseRouter.getInstance({
    primaryUrl: "postgresql://primary",
    replicas: [
      { region: "us-east-1", url: "postgresql://us" },
    ],
  });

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
});
