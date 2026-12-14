import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { redisGet } from "@/lib/redis-client";
import { getAllSkills } from "@/lib/skill-reader";
import { healthCache, cacheKeys, withCache } from "@/lib/cache";
import { checkDatabaseHealth } from "@/lib/db-optimizer";
import { getCircuitBreaker, withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { classifyPublicSkillCatalogCount, isPublicSkillCatalogProbeDegraded } from "@/lib/health-catalog";
import { probeCasCloudStorageHealth } from "@/lib/agent-passport/cas-cloud-adapters";
import { getMcpRuntimeDegradedService, probeMcpRuntimeDetailed } from "@/lib/mcp-health-probe";
import { getBandwidthStatus } from "@/lib/neon-bandwidth-guard";
import { localReplica } from "@/lib/local-replica/embedded-catalog-replica";

/**
 * REPAIR 7 / Phase 5: System Health & Connectivity Endpoint
 *
 * Public callers receive sanitized operational status without leaking internal database
 * counts (skillCount, memoryRecords) or system topology.
 * Authenticated admins receive comprehensive telemetry including:
 *   - Database connectivity and row counts
 *   - Redis/Upstash availability (ping probe)
 *   - Connector fleet health summary (total / healthy / degraded last 24h)
 *   - MCP Streamable HTTP reachability and an authenticated read-only tool call
 *
 * Database connectivity failures return HTTP 503 with standardized RULE 7 error contract
 * and zero leaked credentials or raw SQLSTATE exceptions.
 *
 * 3AM Operational Test: every field is actionable — "degraded" tells you exactly
 * which sub-system to look at first.
 */

export const dynamic = "force-dynamic";

/** Return the first 7 characters of the deployment commit SHA if configured in the environment. */
function getDeploymentCommitSha(): string | null {
  const fullSha =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    process.env.GIT_COMMIT_SHA ||
    null;
  if (!fullSha || typeof fullSha !== "string") return null;
  const trimmed = fullSha.trim();
  return trimmed.length >= 7 ? trimmed.slice(0, 7) : trimmed;
}

/** Probe Redis availability — returns "connected", "unavailable", or "not_configured". */
async function probeRedis(): Promise<"connected" | "unavailable" | "not_configured"> {
  const hasRedis =
    process.env.REDIS_URL ||
    (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!hasRedis) return "not_configured";

  try {
    // A lightweight read is enough to confirm connectivity
    await redisGet("__health_probe__");
    return "connected";
  } catch {
    return "unavailable";
  }
}

/** Summarise connector fleet health over the last 24 h from testedAt timestamps. */
async function connectorFleetSummary(): Promise<{
  totalActive: number;
  probedLast24h: number;
  neverProbed: number;
}> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [totalActive, probedLast24h, neverProbed] = await Promise.all([
    prisma.userConnector.count({ where: { revokedAt: null } }),
    prisma.userConnector.count({ where: { revokedAt: null, testedAt: { gte: cutoff } } }),
    prisma.userConnector.count({ where: { revokedAt: null, testedAt: null } }),
  ]);

  return { totalActive, probedLast24h, neverProbed };
}

/** Probe the DB-backed catalog visible to anonymous free-plan callers. */
async function probePublicSkillCatalog(): Promise<"available" | "empty" | "unavailable"> {
  try {
    const visibleSkillCount = await withCircuitBreaker(() =>
      prisma.skill.count({
        where: {
          featureFlag: true,
          status: { not: "deprecated" },
          accessLevel: "ordinary",
        },
      })
    );
    return classifyPublicSkillCatalogCount(visibleSkillCount);
  } catch (error) {
    console.warn("[Health API] Public skill catalog probe failed", {
      component: "skill-catalog",
      check: "visible-row-count",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return classifyPublicSkillCatalogCount(null);
  }
}

/** Probe core schema & Auth.js persistence tables without exposing row counts or secrets. */
async function probeCoreSchemaAndAuth(): Promise<{
  schema: "available" | "unavailable";
  authPersistence: "available" | "unavailable";
}> {
  try {
    const rows = await withCircuitBreaker(() =>
      prisma.$queryRaw<
        Array<{
          user_tbl: string | null;
          account_tbl: string | null;
          session_tbl: string | null;
          skill_tbl: string | null;
          connector_tbl: string | null;
          activation_tbl: string | null;
        }>
      >`SELECT
          to_regclass('public."User"')::text AS user_tbl,
          to_regclass('public."Account"')::text AS account_tbl,
          to_regclass('public."Session"')::text AS session_tbl,
          to_regclass('public."Skill"')::text AS skill_tbl,
          to_regclass('public."Connector"')::text AS connector_tbl,
          to_regclass('public."SkillActivation"')::text AS activation_tbl`
    );
    const row = rows[0];
    if (!row) {
      return { schema: "unavailable", authPersistence: "unavailable" };
    }
    const authOk = Boolean(row.user_tbl && row.account_tbl && row.session_tbl);
    const schemaOk = authOk && Boolean(row.skill_tbl && row.connector_tbl && row.activation_tbl);
    return {
      schema: schemaOk ? "available" : "unavailable",
      authPersistence: authOk ? "available" : "unavailable",
    };
  } catch (error) {
    console.warn("[Health API] Schema & auth persistence probe failed", {
      component: "database-schema",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return { schema: "unavailable", authPersistence: "unavailable" };
  }
}

/** Probe the DB-backed connector catalog without exposing row counts. */
async function probeConnectorCatalog(): Promise<"available" | "empty" | "unavailable"> {
  try {
    const connectorCount = await withCircuitBreaker(() =>
      prisma.connector.count({
        where: { status: { not: "deprecated" } },
      })
    );
    return classifyPublicSkillCatalogCount(connectorCount);
  } catch (error) {
    console.warn("[Health API] Connector catalog probe failed", {
      component: "connector-catalog",
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return "unavailable";
  }
}

export async function GET(request: NextRequest) {
  try {
    let isAdmin = false;
    let adminUserId: string | null = null;
    try {
      const session = await auth();
      isAdmin = (session?.user?.role === "admin" || session?.user?.role === "platform_owner");
      adminUserId = isAdmin ? session?.user?.id ?? null : null;
    } catch {
      // Unauthenticated or test context — default to public mode
      isAdmin = false;
    }

    // Use cached health check for public (30s TTL), fresh for admin
    const cacheKey = cacheKeys.health();
    const cacheTtl = isAdmin ? 5 : 30; // Admin gets fresher data

    const responseData = await withCache(
      healthCache,
      cacheKey + (isAdmin ? `:admin:${adminUserId ?? "unknown"}` : ":public"),
      cacheTtl,
      async () => {
        // Get circuit breaker state first
        const circuitBreaker = getCircuitBreaker();
        const circuitState = circuitBreaker.getState();

        // Cache an unavailable snapshot too. Without this branch, failed probes
        // escape withCache and every poll immediately repeats the DB request.
        const dbHealth = await checkDatabaseHealth(5000);

        if (!dbHealth.healthy) {
          return {
            status: "degraded",
            database: "unavailable",
            code: "DATABASE_UNAVAILABLE",
            degradedServices: ["database"],
            timestamp: new Date().toISOString(),
            services: {
              database: "unavailable",
              circuitBreaker: circuitState.toLowerCase(),
            },
          };
        }

        // A database-only probe cannot establish that governed skill activation is
        // usable. Verify the immutable artifact layer without exposing its inventory.
        const [registrySkills, schemaAndAuth, publicSkillCatalog, connectorCatalog, casStorageProbe] = await Promise.all([
          getAllSkills(),
          probeCoreSchemaAndAuth(),
          probePublicSkillCatalog(),
          probeConnectorCatalog(),
          process.env.NODE_ENV === "production"
            ? probeCasCloudStorageHealth()
            : Promise.resolve("local_only" as const),
        ]);
        const registryReady = registrySkills.length > 0 && registrySkills.every((skill) => skill.content.trim().length >= 100);
        const casStorage = casStorageProbe;
        const degradedServices: string[] = [];
        if (circuitState !== "CLOSED") degradedServices.push("database");
        if (schemaAndAuth.schema !== "available") degradedServices.push("database-schema");
        if (schemaAndAuth.authPersistence !== "available") degradedServices.push("auth-persistence");
        if (!registryReady) degradedServices.push("registry");
        // No rows is a valid data state (for example, a fresh temporary DB).
        // Keep it visible in skillCatalog without conflating it with an outage.
        if (isPublicSkillCatalogProbeDegraded(publicSkillCatalog)) degradedServices.push("skill-catalog");
        if (connectorCatalog === "unavailable") degradedServices.push("connector-catalog");
        if (casStorage !== "reachable" && casStorage !== "local_only") degradedServices.push("cas-storage");

        const deployedSha = getDeploymentCommitSha();

        // Public health response — never leak internal metrics to anonymous callers
        const data: Record<string, unknown> = {
          status: degradedServices.length === 0 ? "healthy" : "degraded",
          version: deployedSha,
          database: circuitState === "OPEN" ? "circuit_open" : "connected",
          schema: schemaAndAuth.schema,
          authPersistence: schemaAndAuth.authPersistence,
          registry: registryReady ? "available" : "unavailable",
          skillCatalog: publicSkillCatalog,
          connectorCatalog,
          casStorage,
          degradedServices,
          latencyMs: dbHealth.latencyMs,
          timestamp: new Date().toISOString(),
          services: {
            database: circuitState === "CLOSED" ? "operational" : "unavailable",
            schema: schemaAndAuth.schema === "available" ? "operational" : "unavailable",
            authPersistence: schemaAndAuth.authPersistence === "available" ? "operational" : "unavailable",
            skillCatalog: publicSkillCatalog === "available" ? "operational" : publicSkillCatalog,
            connectorCatalog: connectorCatalog === "available" ? "operational" : connectorCatalog,
            casStorage,
            circuitBreaker: circuitState.toLowerCase(),
          },
        };

        if (isAdmin) {
          // Run extended probes concurrently — individual failures must not crash the endpoint
          const [skillCount, memoryCount, redisStatus, mcpRuntimeProbe, connectorSummary] =
            await Promise.all([
              prisma.skill.count().catch(() => null),
              prisma.memoryRecord.count().catch(() => null),
              probeRedis().catch(() => "unavailable" as const),
              probeMcpRuntimeDetailed({
                mcpServerUrl: process.env.MCP_SERVER_URL,
                publicBaseUrl: process.env.NEXT_PUBLIC_URL,
                requestOrigin: request.nextUrl.origin,
                cookie: request.headers.get("cookie"),
                useSameOriginDefault: process.env.NODE_ENV === "production",
              }).catch(() => ({ status: "unavailable" as const, failureReason: "endpoint_unavailable" as const })),
              connectorFleetSummary().catch(() => null),
            ]);

          const mcpRuntimeStatus = mcpRuntimeProbe.status;
          data.dbCircuitState = circuitState;
          data.skillCount = skillCount;
          data.skillsInRegistry = registrySkills.length;
          data.memoryRecords = memoryCount;
          data.redis = redisStatus;
          data.mcpEndpointReachability = mcpRuntimeStatus === "unavailable" || mcpRuntimeStatus === "not_configured"
            ? mcpRuntimeStatus
            : "reachable";
          data.mcpRuntime = mcpRuntimeStatus;
          data.mcpRuntimeFailureReason = mcpRuntimeProbe.failureReason ?? null;
          data.connectors = connectorSummary;

          if (redisStatus === "unavailable") degradedServices.push("redis");
          const mcpDegradedService = getMcpRuntimeDegradedService(mcpRuntimeStatus);
          if (mcpDegradedService) degradedServices.push(mcpDegradedService);
          if (skillCount === null || memoryCount === null) degradedServices.push("database-counts");
          if (connectorSummary === null) degradedServices.push("connector-fleet");
          data.degradedServices = degradedServices;
          data.status = degradedServices.length === 0 ? "healthy" : "degraded";

          // FS-26: Neon bandwidth telemetry — critical for preventing quota exhaustion
          data.neonBandwidth = getBandwidthStatus();
          data.localReplica = localReplica.getTelemetry();
        }

        return data;
      }
    );

    const httpStatus = responseData.status === "degraded" ? 207 : 200;
    return NextResponse.json(responseData, { status: httpStatus });
  } catch (error: unknown) {
    // REPAIR 7: Database exceptions sanitized; never expose raw error strings, credentials, or SQL
    console.error("[Health API Error]", error);
    const circuitBreaker = getCircuitBreaker();
    const circuitState = circuitBreaker.getState();
    const deployedSha = getDeploymentCommitSha();

    return NextResponse.json(
      {
        status: "degraded",
        version: deployedSha,
        database: "unavailable",
        degradedServices: ["database"],
        error: "Database connectivity check failed",
        code: "DATABASE_UNAVAILABLE",
        services: {
          database: "unavailable",
          circuitBreaker: circuitState.toLowerCase(),
        },
      },
      { status: 503 }
    );
  }
}
