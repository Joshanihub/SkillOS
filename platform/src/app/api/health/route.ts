import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { redisGet } from "@/lib/redis-client";
import { getAllSkills } from "@/lib/skill-reader";
import { healthCache, cacheKeys, withCache } from "@/lib/cache";
import { checkDatabaseHealth } from "@/lib/db-optimizer";
import { getCircuitBreaker, withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { classifyPublicSkillCatalogCount, isPublicSkillCatalogProbeDegraded } from "@/lib/health-catalog";
import { isCasCloudStorageConfigured } from "@/lib/agent-passport/cas-cloud-adapters";

/**
 * REPAIR 7 / Phase 5: System Health & Connectivity Endpoint
 *
 * Public callers receive sanitized operational status without leaking internal database
 * counts (skillCount, memoryRecords) or system topology.
 * Authenticated admins receive comprehensive telemetry including:
 *   - Database connectivity and row counts
 *   - Redis/Upstash availability (ping probe)
 *   - Connector fleet health summary (total / healthy / degraded last 24h)
 *   - MCP endpoint reachability (does not authenticate a tool call)
 *
 * Database connectivity failures return HTTP 503 with standardized RULE 7 error contract
 * and zero leaked credentials or raw SQLSTATE exceptions.
 *
 * 3AM Operational Test: every field is actionable — "degraded" tells you exactly
 * which sub-system to look at first.
 */

export const dynamic = "force-dynamic";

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

/** Probe public MCP endpoint reachability — this does not verify authenticated tool execution. */
async function probeMcpEndpoint(): Promise<"reachable_unverified" | "unavailable" | "not_configured"> {
  const mcpUrl = process.env.MCP_SERVER_URL;
  if (!mcpUrl) return "not_configured";

  try {
    const endpoint = new URL(mcpUrl);
    const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
    endpoint.pathname = endpoint.pathname.replace(/\/+$/, "");
    if (
      endpoint.pathname !== "/api/mcp" || endpoint.search || endpoint.hash || endpoint.username || endpoint.password ||
      (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && isLocalHost))
    ) {
      return "unavailable";
    }
    if (!isLocalHost && endpoint.origin !== new URL(process.env.NEXT_PUBLIC_URL ?? "https://founderskillos.xyz").origin) {
      return "unavailable";
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3_000);
    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    }).finally(() => clearTimeout(timeout));
    if (!res.ok) return "unavailable";
    const data = await res.json() as { status?: string; transport?: string };
    return data.status === "ok" && data.transport === "stateless-streamable-http" ? "reachable_unverified" : "unavailable";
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

export async function GET() {
  try {
    let isAdmin = false;
    try {
      const session = await auth();
      isAdmin = (session?.user?.role === "admin" || session?.user?.role === "platform_owner");
    } catch {
      // Unauthenticated or test context — default to public mode
      isAdmin = false;
    }

    // Use cached health check for public (30s TTL), fresh for admin
    const cacheKey = cacheKeys.health();
    const cacheTtl = isAdmin ? 5 : 30; // Admin gets fresher data

    const responseData = await withCache(
      healthCache,
      cacheKey + (isAdmin ? ':admin' : ':public'),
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
        const [registrySkills, publicSkillCatalog] = await Promise.all([
          getAllSkills(),
          probePublicSkillCatalog(),
        ]);
        const registryReady = registrySkills.length > 0 && registrySkills.every((skill) => skill.content.trim().length >= 100);
        const casStorageConfigured = isCasCloudStorageConfigured();
        const casStorage = casStorageConfigured
          ? "configured"
          : process.env.NODE_ENV === "production" ? "unavailable" : "local_only";
        const degradedServices: string[] = [];
        if (circuitState !== "CLOSED") degradedServices.push("database");
        if (!registryReady) degradedServices.push("registry");
        // No rows is a valid data state (for example, a fresh temporary DB).
        // Keep it visible in skillCatalog without conflating it with an outage.
        if (isPublicSkillCatalogProbeDegraded(publicSkillCatalog)) degradedServices.push("skill-catalog");
        if (casStorage === "unavailable") degradedServices.push("cas-storage");

        // Public health response — never leak internal metrics to anonymous callers
        const data: Record<string, unknown> = {
          status: degradedServices.length === 0 ? "healthy" : "degraded",
          database: circuitState === "OPEN" ? "circuit_open" : "connected",
          registry: registryReady ? "available" : "unavailable",
          skillCatalog: publicSkillCatalog,
          casStorage,
          degradedServices,
          latencyMs: dbHealth.latencyMs,
          timestamp: new Date().toISOString(),
          services: {
            database: circuitState === "CLOSED" ? "operational" : "unavailable",
            skillCatalog: publicSkillCatalog === "available" ? "operational" : publicSkillCatalog,
            casStorage,
            circuitBreaker: circuitState.toLowerCase(),
          },
        };

        if (isAdmin) {
          // Run extended probes concurrently — individual failures must not crash the endpoint
          const [skillCount, memoryCount, redisStatus, mcpEndpointStatus, connectorSummary] =
            await Promise.all([
              prisma.skill.count().catch(() => null),
              prisma.memoryRecord.count().catch(() => null),
              probeRedis().catch(() => "unavailable" as const),
              probeMcpEndpoint().catch(() => "unavailable" as const),
              connectorFleetSummary().catch(() => null),
            ]);

          data.dbCircuitState = circuitState;
          data.skillCount = skillCount;
          data.skillsInRegistry = registrySkills.length;
          data.memoryRecords = memoryCount;
          data.redis = redisStatus;
          data.mcpEndpointReachability = mcpEndpointStatus;
          data.mcpRuntime = "authenticated_tool_execution_unverified";
          data.connectors = connectorSummary;

          if (redisStatus === "unavailable") degradedServices.push("redis");
          if (mcpEndpointStatus !== "reachable_unverified") degradedServices.push("mcp-runtime");
          if (mcpEndpointStatus === "reachable_unverified") degradedServices.push("mcp-runtime-auth-unverified");
          if (skillCount === null || memoryCount === null) degradedServices.push("database-counts");
          if (connectorSummary === null) degradedServices.push("connector-fleet");
          data.degradedServices = degradedServices;
          data.status = degradedServices.length === 0 ? "healthy" : "degraded";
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

    return NextResponse.json(
      {
        status: "degraded",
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
