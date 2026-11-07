import assert from "node:assert/strict";
import test from "node:test";
import {
  DEGRADED_POLL_INTERVAL_MS,
  fetchHealthSnapshot,
  getHealthDegradationMessage,
  getHealthPollInterval,
  isUniversalPlatformOutage,
  HEALTHY_POLL_INTERVAL_MS,
} from "./health-polling";

test("healthy services use the lower-frequency poll interval", () => {
  assert.equal(getHealthPollInterval("healthy"), HEALTHY_POLL_INTERVAL_MS);
  assert.equal(HEALTHY_POLL_INTERVAL_MS, 300_000);
});

test("unknown and degraded states keep a bounded recovery poll", () => {
  assert.equal(getHealthPollInterval("degraded"), DEGRADED_POLL_INTERVAL_MS);
  assert.equal(getHealthPollInterval(undefined), DEGRADED_POLL_INTERVAL_MS);
  assert.equal(DEGRADED_POLL_INTERVAL_MS, 60_000);
});

test("degraded health details name affected services without exposing unknown identifiers", () => {
  assert.equal(
    getHealthDegradationMessage({ status: "degraded", degradedServices: ["skill-catalog", "redis", "mcp-runtime", "secret-host"] }),
    "Affected services: Public skill catalog, Redis cache, MCP runtime (unavailable or unconfigured)."
  );
  assert.equal(getHealthDegradationMessage({ status: "degraded" }), null);
});

test("CAS degradation copy identifies an unconfigured adapter or a failed health probe", () => {
  assert.equal(
    getHealthDegradationMessage({
      status: "degraded",
      degradedServices: ["cas-storage"],
      casStorage: "unavailable",
    }),
    "Affected services: CAS storage probe failed.",
  );
  assert.equal(
    getHealthDegradationMessage({
      status: "degraded",
      degradedServices: ["cas-storage"],
      casStorage: "not_configured",
    }),
    "Affected services: CAS storage is not configured.",
  );
});

test("MCP degradation copy distinguishes reachability, authentication, and execution states", () => {
  assert.equal(
    getHealthDegradationMessage({ status: "degraded", degradedServices: ["mcp-runtime-auth-unverified"] }),
    "Affected services: MCP authenticated tool execution (unverified)."
  );
  assert.equal(
    getHealthDegradationMessage({ status: "degraded", degradedServices: ["mcp-runtime-auth-failed", "mcp-runtime-tool-failed"] }),
    "Affected services: MCP authentication (failed), MCP tool execution (failed)."
  );
  assert.equal(
    getHealthDegradationMessage({
      status: "degraded",
      degradedServices: ["mcp-runtime"],
      mcpRuntimeFailureReason: "invalid_configuration",
    }),
    "Affected services: MCP workflow endpoint configuration is invalid."
  );
  assert.equal(
    getHealthDegradationMessage({
      status: "degraded",
      degradedServices: ["mcp-runtime"],
      mcpRuntimeFailureReason: "endpoint_unavailable",
    }),
    "Affected services: MCP workflow endpoint is unreachable."
  );
});

test("a healthy status check performs one request and returns the response", async () => {
  let requests = 0;
  const health = await fetchHealthSnapshot(async () => {
    requests += 1;
    return new Response(JSON.stringify({ status: "healthy", database: "connected" }), { status: 200 });
  });

  assert.equal(requests, 1);
  assert.equal(health.status, "healthy");
});

test("a healthy status check includes the version field when provided", async () => {
  const health = await fetchHealthSnapshot(async () => {
    return new Response(JSON.stringify({ status: "healthy", database: "connected", version: "0cb13cf" }), { status: 200 });
  });

  assert.equal(health.status, "healthy");
  assert.equal(health.version, "0cb13cf");
});

test("a non-success response reports a safe unavailable state without retrying", async () => {
  let requests = 0;
  const health = await fetchHealthSnapshot(async () => {
    requests += 1;
    return new Response("", { status: 503 });
  });

  assert.equal(requests, 1);
  assert.equal(health.status, "down");
});

test("a network failure reports unavailable instead of remaining in checking", async () => {
  const health = await fetchHealthSnapshot(async () => {
    throw new TypeError("network unavailable");
  });

  assert.equal(health.status, "down");
});

test("dynamic degradation scoping suppresses non-universal alerts on general browsing routes", () => {
  const mcpDegraded = {
    status: "degraded",
    degradedServices: ["mcp-runtime"],
    mcpRuntimeFailureReason: "endpoint_unavailable" as const,
  };

  // On home, catalog, or doc pages: MCP runtime alerts are suppressed
  assert.equal(getHealthDegradationMessage(mcpDegraded, { pathname: "/" }), null);
  assert.equal(getHealthDegradationMessage(mcpDegraded, { pathname: "/skills" }), null);
  assert.equal(getHealthDegradationMessage(mcpDegraded, { pathname: "/docs" }), null);

  // On workflow surfaces: MCP runtime alerts appear dynamically
  assert.equal(
    getHealthDegradationMessage(mcpDegraded, { pathname: "/dashboard/workflows" }),
    "Affected services: MCP workflow endpoint is unreachable."
  );
  assert.equal(
    getHealthDegradationMessage(mcpDegraded, { pathname: "/workflows" }),
    "Affected services: MCP workflow endpoint is unreachable."
  );

  // On admin surfaces: all diagnostics appear
  assert.equal(
    getHealthDegradationMessage(mcpDegraded, { pathname: "/admin/system" }),
    "Affected services: MCP workflow endpoint is unreachable."
  );
});

test("universal platform outages appear across all routes and user contexts", () => {
  const dbOutage = {
    status: "degraded",
    database: "circuit_open",
    degradedServices: ["database"],
  };

  assert.equal(isUniversalPlatformOutage(dbOutage), true);
  assert.equal(
    getHealthDegradationMessage(dbOutage, { pathname: "/" }),
    "Affected services: Database."
  );
  assert.equal(
    getHealthDegradationMessage(dbOutage, { pathname: "/dashboard/workflows" }),
    "Affected services: Database."
  );
  assert.equal(
    getHealthDegradationMessage(dbOutage, { pathname: "/admin/system" }),
    "Affected services: Database."
  );
});

